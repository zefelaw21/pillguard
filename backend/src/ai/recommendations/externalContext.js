/**
 * External Context Service
 * ─────────────────────────────────────────────────────────────
 * Fetches real-world signals that affect medicine demand:
 *   1. Current + 30-day forecast weather (Open-Meteo, free, no API key)
 *   2. Disease pressure derived from weather + season + month
 *   3. Medicine demand impact per disease
 *
 * Used to enrich purchase recommendations with real-world reasoning
 * beyond just database sales history.
 */

const https = require('https');

// ── City coordinates (extend as needed) ──────────────────────
const CITY_COORDS = {
  'Bahirdar':    { lat: 11.5936, lon: 37.3906 },
  'Addis Ababa': { lat: 9.0320,  lon: 38.7469 },
  'Gondar':      { lat: 12.6031, lon: 37.4600 },
  'Hawassa':     { lat: 7.0621,  lon: 38.4769 },
  'Dire Dawa':   { lat: 9.5931,  lon: 41.8613 },
  'Mekelle':     { lat: 13.4965, lon: 39.4716 },
  'Jimma':       { lat: 7.6760,  lon: 36.8343 },
  'Dessie':      { lat: 11.1333, lon: 39.6333 },
};

// ── Medicine → disease demand map ────────────────────────────
// Specifies which diseases/conditions increase demand for each medicine category
const MEDICINE_DEMAND_MAP = {
  // Antimalarials
  'Artemether':          ['malaria'],
  'Artesunate':          ['malaria'],
  'Chloroquine':         ['malaria'],
  'Quinine':             ['malaria'],
  'Lumefantrine':        ['malaria'],
  // Antibiotics
  'Amoxicillin':         ['respiratory_infection', 'pneumonia', 'typhoid'],
  'Azithromycin':        ['respiratory_infection', 'pneumonia'],
  'Ciprofloxacin':       ['typhoid', 'diarrhea', 'urinary_infection'],
  'Metronidazole':       ['diarrhea', 'dysentery', 'parasites'],
  'Doxycycline':         ['malaria', 'respiratory_infection'],
  'Cotrimoxazole':       ['respiratory_infection', 'diarrhea', 'pneumonia'],
  'Erythromycin':        ['respiratory_infection', 'pneumonia'],
  // Antipyretics / Analgesics
  'Paracetamol':         ['malaria', 'respiratory_infection', 'fever', 'flu'],
  'Ibuprofen':           ['fever', 'flu', 'respiratory_infection'],
  'Aspirin':             ['fever', 'flu'],
  // Antidiarrheals / ORS
  'ORS':                 ['diarrhea', 'cholera', 'dehydration'],
  'Oral Rehydration':    ['diarrhea', 'cholera', 'dehydration'],
  'Loperamide':          ['diarrhea'],
  'Zinc':                ['diarrhea'],
  // Respiratory
  'Salbutamol':          ['asthma', 'respiratory_infection'],
  'Prednisolone':        ['asthma', 'respiratory_infection'],
  'Dexamethasone':       ['asthma', 'meningitis', 'severe_infection'],
  'Beclomethasone':      ['asthma'],
  // Antiparasitic
  'Albendazole':         ['parasites', 'worms'],
  'Mebendazole':         ['parasites', 'worms'],
  'Praziquantel':        ['parasites'],
  // Antifungal
  'Fluconazole':         ['fungal_infection'],
  'Griseofulvin':        ['fungal_infection'],
  // Vitamins / Supplements
  'Vitamin A':           ['malnutrition', 'measles'],
  'Folic Acid':          ['anemia', 'pregnancy'],
  'Iron':                ['anemia'],
  'Vitamin C':           ['flu', 'respiratory_infection'],
  // Chronic disease (less seasonal but included)
  'Metformin':           ['diabetes'],
  'Insulin Glargine':    ['diabetes'],
  'Amlodipine':          ['hypertension'],
  'Atorvastatin':        ['cardiovascular'],
  'Omeprazole':          ['gastric'],
  'Cetirizine':          ['allergy', 'flu'],
  // Antihelminthics
  'Ivermectin':          ['parasites', 'river_blindness'],
};

// ── Ethiopia seasonal disease calendar ───────────────────────
// Based on Ethiopian Public Health Institute data + WHO seasonal patterns
// Months: 1=Jan … 12=Dec
const SEASONAL_DISEASE_PRESSURE = {
  // Rainy season June–September: malaria, diarrhea, cholera, typhoid peak
  malaria:              { peakMonths: [6,7,8,9,10],   offMonths: [12,1,2,3] },
  diarrhea:             { peakMonths: [6,7,8,9],       offMonths: [12,1,2]   },
  cholera:              { peakMonths: [7,8,9],          offMonths: [1,2,3,4]  },
  typhoid:              { peakMonths: [6,7,8,9],        offMonths: [12,1,2]   },
  // Dry season Oct–Feb: respiratory, TB, meningitis
  respiratory_infection:{ peakMonths: [10,11,12,1,2],  offMonths: [6,7,8]    },
  pneumonia:            { peakMonths: [11,12,1,2],      offMonths: [6,7,8,9]  },
  asthma:               { peakMonths: [10,11,12,1,2],  offMonths: [6,7]      },
  flu:                  { peakMonths: [11,12,1,2],      offMonths: [6,7,8]    },
  meningitis:           { peakMonths: [1,2,3,4],        offMonths: [7,8,9]    },
  // Parasites: post-rainy season
  parasites:            { peakMonths: [9,10,11],        offMonths: [1,2,3]    },
  worms:                { peakMonths: [9,10,11],        offMonths: [1,2,3]    },
  // Fever: year-round but worse in rainy
  fever:                { peakMonths: [6,7,8,9,10],    offMonths: []          },
  // Allergies: dry/dusty season
  allergy:              { peakMonths: [2,3,4,5],        offMonths: [7,8,9]    },
  // Fungal: rainy season humidity
  fungal_infection:     { peakMonths: [7,8,9,10],      offMonths: [1,2,3]    },
};

// ── HTTP helper ───────────────────────────────────────────────
const fetchJson = (url) => new Promise((resolve, reject) => {
  https.get(url, { timeout: 8000 }, (res) => {
    let data = '';
    res.on('data', chunk => { data += chunk; });
    res.on('end', () => {
      try { resolve(JSON.parse(data)); }
      catch (e) { reject(new Error('JSON parse error')); }
    });
  }).on('error', reject).on('timeout', () => reject(new Error('timeout')));
});

// ── Fetch weather from Open-Meteo (free, no API key) ─────────
const fetchWeather = async (city) => {
  const coords = CITY_COORDS[city];
  if (!coords) return null;

  try {
    // Current conditions + 16-day daily forecast
    const url = `https://api.open-meteo.com/v1/forecast?` +
      `latitude=${coords.lat}&longitude=${coords.lon}` +
      `&current=temperature_2m,relative_humidity_2m,precipitation,weathercode` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weathercode` +
      `&timezone=Africa%2FAddis_Ababa&forecast_days=16`;

    const data = await fetchJson(url);

    const current = {
      temp:     data.current?.temperature_2m,
      humidity: data.current?.relative_humidity_2m,
      rain_mm:  data.current?.precipitation,
      code:     data.current?.weathercode,
    };

    // Summarise next 30 days (use 16-day forecast, extrapolate for rest)
    const daily = data.daily || {};
    const next30 = {
      avgTempMax:    avg(daily.temperature_2m_max || []),
      avgTempMin:    avg(daily.temperature_2m_min || []),
      totalRain_mm:  sum(daily.precipitation_sum || []),
      rainyDays:     (daily.precipitation_sum || []).filter(p => p > 1).length,
    };

    return { city, current, next30, fetchedAt: new Date().toISOString() };
  } catch (err) {
    // Weather fetch failed — return null so we gracefully degrade
    return null;
  }
};

// ── Derive disease pressure from weather + season ─────────────
const getDiseasePresure = (weather, city, country) => {
  const now = new Date();
  const month = now.getMonth() + 1; // 1–12
  const nextMonth = month === 12 ? 1 : month + 1;

  const diseases = [];

  // ── Seasonal pressure (always applied) ────────────────────
  for (const [disease, pattern] of Object.entries(SEASONAL_DISEASE_PRESSURE)) {
    const isPeakNow   = pattern.peakMonths.includes(month);
    const isPeakNext  = pattern.peakMonths.includes(nextMonth);
    const isOffNow    = pattern.offMonths.includes(month);

    if (isPeakNow || isPeakNext) {
      diseases.push({
        disease,
        pressure: isPeakNow ? 'HIGH' : 'RISING',
        reason: isPeakNow
          ? `Peak season for ${disease.replace(/_/g, ' ')} in ${getMonthName(month)}`
          : `${disease.replace(/_/g, ' ')} season beginning next month (${getMonthName(nextMonth)})`,
      });
    } else if (!isOffNow) {
      diseases.push({
        disease,
        pressure: 'MODERATE',
        reason: `${disease.replace(/_/g, ' ')} present at moderate levels`,
      });
    }
  }

  // ── Weather-triggered boosts ───────────────────────────────
  if (weather) {
    const { current, next30 } = weather;

    // Heavy rain → malaria, diarrhea, cholera boost
    if (current.rain_mm > 5 || next30.totalRain_mm > 80) {
      boostDisease(diseases, 'malaria',  'Heavy rainfall detected — elevated malaria mosquito breeding risk');
      boostDisease(diseases, 'diarrhea', 'Heavy rainfall detected — elevated waterborne disease risk');
      boostDisease(diseases, 'cholera',  'Heavy rainfall detected — cholera risk elevated');
    }

    // High humidity (>80%) → fungal, respiratory
    if (current.humidity > 80) {
      boostDisease(diseases, 'fungal_infection',    `High humidity (${current.humidity}%) — fungal infection risk elevated`);
      boostDisease(diseases, 'respiratory_infection', `High humidity (${current.humidity}%) — respiratory infection risk elevated`);
    }

    // Cold temperatures → respiratory, flu
    if (current.temp < 15 || next30.avgTempMax < 20) {
      boostDisease(diseases, 'respiratory_infection', `Cool temperatures (${current.temp}°C) — respiratory infection risk elevated`);
      boostDisease(diseases, 'flu',   `Cool temperatures — flu risk elevated`);
      boostDisease(diseases, 'asthma', `Cool temperatures — asthma risk elevated`);
    }

    // Hot dry weather → dehydration, fever
    if (current.temp > 32 && current.humidity < 40) {
      boostDisease(diseases, 'fever',      `High temperature (${current.temp}°C), low humidity — fever risk elevated`);
      boostDisease(diseases, 'diarrhea',   `Hot dry weather — dehydration and diarrhea risk elevated`);
    }
  }

  return diseases;
};

// ── Map diseases to medicines ─────────────────────────────────
const getMedicineDemandFactors = (medicineName, diseasesPressure) => {
  // Find matching diseases for this medicine (case-insensitive partial match)
  const medNameLower = medicineName.toLowerCase();

  // Find the medicine in our map (exact or partial key match)
  let relevantDiseases = [];
  for (const [med, diseases] of Object.entries(MEDICINE_DEMAND_MAP)) {
    if (medNameLower.includes(med.toLowerCase()) || med.toLowerCase().includes(medNameLower)) {
      relevantDiseases = diseases;
      break;
    }
  }

  if (relevantDiseases.length === 0) return null;

  // Filter active disease pressures that match this medicine
  const activeFactors = diseasesPressure.filter(d =>
    relevantDiseases.includes(d.disease) && d.pressure !== 'LOW'
  );

  if (activeFactors.length === 0) return null;

  return {
    diseases: activeFactors,
    demandBoost: activeFactors.some(d => d.pressure === 'HIGH') ? 'HIGH'
               : activeFactors.some(d => d.pressure === 'RISING') ? 'RISING'
               : 'MODERATE',
  };
};

// ── Main export — build full external context ─────────────────
const getExternalContext = async () => {
  const city    = process.env.PHARMACY_CITY    || 'Bahirdar';
  const region  = process.env.PHARMACY_REGION  || 'Amhara Region';
  const country = process.env.PHARMACY_COUNTRY || 'Ethiopia';

  const now = new Date();
  const month = now.getMonth() + 1;
  const nextMonth = month === 12 ? 1 : month + 1;

  // Fetch weather (may return null if network unavailable)
  const weather = await fetchWeather(city);

  // Get disease pressure for this month + next month
  const diseasesPressure = getDiseasePresure(weather, city, country);

  return {
    city,
    region,
    country,
    currentMonth: getMonthName(month),
    nextMonth: getMonthName(nextMonth),
    weather: weather ? {
      current: {
        temp_c:   weather.current.temp,
        humidity: weather.current.humidity,
        rain_mm:  weather.current.rain_mm,
        condition: describeWeatherCode(weather.current.code),
      },
      next30Days: {
        avgMaxTemp:  weather.next30.avgTempMax?.toFixed(1),
        avgMinTemp:  weather.next30.avgTempMin?.toFixed(1),
        totalRain_mm: weather.next30.totalRain_mm?.toFixed(0),
        rainyDays:    weather.next30.rainyDays,
        outlook: weather.next30.totalRain_mm > 80 ? 'Wet — elevated disease risk expected'
               : weather.next30.totalRain_mm < 10 ? 'Dry — respiratory and dust-related risk expected'
               : 'Mixed — moderate disease risk',
      },
      source: 'Open-Meteo (open-meteo.com)',
      fetchedAt: weather.fetchedAt,
    } : null,
    weatherUnavailable: !weather,
    diseasesPressure,
    getMedicineDemandFactors: (medicineName) => getMedicineDemandFactors(medicineName, diseasesPressure),
  };
};

// ── Helpers ───────────────────────────────────────────────────
const avg = (arr) => arr.length ? arr.reduce((a, b) => a + (b || 0), 0) / arr.length : 0;
const sum = (arr) => arr.reduce((a, b) => a + (b || 0), 0);

const getMonthName = (m) => [
  'January','February','March','April','May','June',
  'July','August','September','October','November','December'
][m - 1];

const boostDisease = (diseases, name, reason) => {
  const existing = diseases.find(d => d.disease === name);
  if (existing) {
    if (existing.pressure !== 'HIGH') existing.pressure = 'HIGH';
    existing.reason += `. ${reason}`;
  } else {
    diseases.push({ disease: name, pressure: 'HIGH', reason });
  }
};

// WMO weather code descriptions
const describeWeatherCode = (code) => {
  if (code === 0) return 'Clear sky';
  if (code <= 3) return 'Partly cloudy';
  if (code <= 49) return 'Foggy';
  if (code <= 67) return 'Rainy';
  if (code <= 77) return 'Snowy/Sleet';
  if (code <= 82) return 'Rain showers';
  if (code <= 99) return 'Thunderstorm';
  return 'Unknown';
};

module.exports = { getExternalContext };
