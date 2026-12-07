/**
 * DEMO SEED — Realistic medicine inventory data
 * Run: node prisma/demo-seed.js
 */
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

const daysAgo   = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d; };
const daysAhead = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
const rand      = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

async function main() {
  console.log('🌱 Loading demo data...\n');

  const distributor = await prisma.pharmacy.findFirst({ where: { name: 'Main Distributor' } });
  const pharmacy1   = await prisma.pharmacy.findFirst({ where: { name: 'City Pharmacy' } });
  const pharmacy2   = await prisma.pharmacy.findFirst({ where: { name: 'HealthPlus Pharmacy' } });
  const admin       = await prisma.user.findFirst({ where: { role: 'ADMIN' } });

  if (!distributor || !pharmacy1 || !pharmacy2) {
    console.error('❌ Run the main seed first: node prisma/seed.js');
    process.exit(1);
  }

  // ── Add 2 more pharmacies ─────────────────────────────────
  console.log('🏥 Adding 2 more pharmacies...');

  const pharmacy3 = await prisma.pharmacy.upsert({
    where: { id: 'pharmacy-003' },
    update: {},
    create: { id: 'pharmacy-003', name: 'MedCare Pharmacy', address: '78 Hospital Road, Bahirdar', phone: '+251-333-333-333' },
  });
  const pharmacy4 = await prisma.pharmacy.upsert({
    where: { id: 'pharmacy-004' },
    update: {},
    create: { id: 'pharmacy-004', name: 'Green Cross Pharmacy', address: '15 Tana Street, Bahirdar', phone: '+251-444-444-444' },
  });
  console.log(`  ✅ ${pharmacy3.name}, ${pharmacy4.name}`);

  const hashedMgr    = await bcrypt.hash('Manager@123', 12);
  const hashedSeller = await bcrypt.hash('Seller@123', 12);

  const manager3 = await prisma.user.upsert({
    where: { email: 'manager3@medcare.com' },
    update: {},
    create: { name: 'David Manager', email: 'manager3@medcare.com', password: hashedMgr, role: 'PHARMACY_MANAGER', pharmacyId: pharmacy3.id },
  });
  const seller3 = await prisma.user.upsert({
    where: { email: 'seller3@medcare.com' },
    update: {},
    create: { name: 'Eva Seller', email: 'seller3@medcare.com', password: hashedSeller, role: 'SELLER', pharmacyId: pharmacy3.id },
  });
  const manager4 = await prisma.user.upsert({
    where: { email: 'manager4@greencross.com' },
    update: {},
    create: { name: 'Frank Manager', email: 'manager4@greencross.com', password: hashedMgr, role: 'PHARMACY_MANAGER', pharmacyId: pharmacy4.id },
  });
  const seller4 = await prisma.user.upsert({
    where: { email: 'seller4@greencross.com' },
    update: {},
    create: { name: 'Grace Seller', email: 'seller4@greencross.com', password: hashedSeller, role: 'SELLER', pharmacyId: pharmacy4.id },
  });
  console.log(`  ✅ Managers: ${manager3.email}, ${manager4.email}`);
  console.log(`  ✅ Sellers:  ${seller3.email}, ${seller4.email}`);

  const allPharmacies = [
    { ph: pharmacy1, mgr: await prisma.user.findFirst({ where: { pharmacyId: pharmacy1.id, role: 'PHARMACY_MANAGER' } }), seller: await prisma.user.findFirst({ where: { pharmacyId: pharmacy1.id, role: 'SELLER' } }) },
    { ph: pharmacy2, mgr: await prisma.user.findFirst({ where: { pharmacyId: pharmacy2.id, role: 'PHARMACY_MANAGER' } }), seller: await prisma.user.findFirst({ where: { pharmacyId: pharmacy2.id, role: 'SELLER' } }) },
    { ph: pharmacy3, mgr: manager3, seller: seller3 },
    { ph: pharmacy4, mgr: manager4, seller: seller4 },
  ];

  const medicines = await prisma.medicine.findMany({ where: { isActive: true } });
  const medMap = Object.fromEntries(medicines.map(m => [m.name, m]));

  // Profile: stock level and daily usage per pharmacy per medicine
  const medicineProfiles = [
    { name: 'Paracetamol',
      stocks: [450, 1200, 800, 60],
      dailyAvg: [42, 35, 28, 40],
      expiries: [180, 365, 300, 365] },
    { name: 'Amoxicillin',
      stocks: [180, 320, 600, 50],
      dailyAvg: [28, 15, 20, 30],
      expiries: [90, 270, 365, 180] },
    { name: 'Metformin',
      stocks: [600, 85, 400, 900],
      dailyAvg: [20, 22, 18, 15],
      expiries: [365, 365, 365, 400] },
    { name: 'Insulin Glargine',
      stocks: [45, 120, 300, 20],
      dailyAvg: [12, 10, 8, 14],
      expiries: [60, 180, 365, 90] },
    { name: 'Amlodipine',
      stocks: [800, 200, 150, 700],
      dailyAvg: [18, 20, 22, 16],
      expiries: [365, 25, 180, 365] },
    { name: 'Omeprazole',
      stocks: [300, 650, 100, 500],
      dailyAvg: [30, 25, 35, 20],
      expiries: [180, 300, 60, 365] },
    { name: 'Cetirizine',
      stocks: [1000, 50, 400, 300],
      dailyAvg: [15, 18, 12, 20],
      expiries: [400, 365, 300, 365] },
    { name: 'Azithromycin',
      stocks: [240, 480, 200, 350],
      dailyAvg: [22, 18, 25, 15],
      expiries: [150, 280, 200, 365] },
    { name: 'Ibuprofen',
      stocks: [700, 150, 500, 80],
      dailyAvg: [38, 35, 30, 40],
      expiries: [300, 365, 365, 180] },
    { name: 'Atorvastatin',
      stocks: [500, 300, 600, 400],
      dailyAvg: [12, 14, 10, 16],
      expiries: [400, 350, 400, 365] },
  ];

  console.log('\n📦 Creating batches...');
  for (const profile of medicineProfiles) {
    const med = medMap[profile.name];
    if (!med) continue;

    for (let i = 0; i < allPharmacies.length; i++) {
      const { ph, mgr } = allPharmacies[i];
      const stock   = profile.stocks[i];
      const expDays = profile.expiries[i];

      const batch = await prisma.medicineBatch.create({
        data: {
          medicineId: med.id,
          pharmacyId: ph.id,
          quantity: stock,
          initialQuantity: stock + rand(100, 500),
          expiryDate: daysAhead(expDays),
          batchNumber: `${ph.id.slice(-3).toUpperCase()}-${med.name.slice(0,3).toUpperCase()}-${rand(1000,9999)}`,
          costPerUnit: parseFloat((rand(5, 50) * 0.1).toFixed(2)),
          registeredById: mgr?.id || admin.id,
        },
      });

      await prisma.stockTransaction.create({
        data: {
          batchId: batch.id, pharmacyId: ph.id, medicineId: med.id,
          type: 'DISTRIBUTION', quantity: batch.initialQuantity,
          quantityBefore: 0, quantityAfter: batch.initialQuantity,
          createdById: admin.id,
        },
      });
    }

    // Distributor batch
    await prisma.medicineBatch.create({
      data: {
        medicineId: med.id,
        pharmacyId: distributor.id,
        quantity: rand(1500, 3000),
        initialQuantity: rand(2000, 4000),
        expiryDate: daysAhead(rand(300, 500)),
        batchNumber: `DIST-${med.name.slice(0,3).toUpperCase()}-${rand(1000,9999)}`,
        costPerUnit: parseFloat((rand(3, 40) * 0.1).toFixed(2)),
        registeredById: admin.id,
      },
    });

    console.log(`  ✅ ${profile.name}: ${allPharmacies.map((_, i) => profile.stocks[i]).join(' | ')} units across 4 pharmacies`);
  }

  // ── 90-day sales history for all 4 pharmacies ─────────────
  console.log('\n📊 Generating 90-day sales history...');
  for (const profile of medicineProfiles) {
    const med = medMap[profile.name];
    if (!med) continue;

    for (let i = 0; i < allPharmacies.length; i++) {
      const { ph, seller } = allPharmacies[i];
      const avg     = profile.dailyAvg[i];
      const salesData = [];

      for (let day = 89; day >= 0; day--) {
        const saleDate = daysAgo(day);
        const isWeekend = saleDate.getDay() === 0 || saleDate.getDay() === 6;
        const trendFactor = day < 14 ? 1.25 : 1.0;
        const qty = Math.max(1, Math.round((avg + rand(-3, 3)) * (isWeekend ? 0.7 : 1.0) * trendFactor));
        salesData.push({
          pharmacyId: ph.id,
          medicineId: med.id,
          soldById: seller?.id || null,
          quantity: qty,
          saleDate,
        });
      }
      await prisma.dailySale.createMany({ data: salesData });
    }
    console.log(`  ✅ ${profile.name}: 90 days × 4 pharmacies`);
  }

  // ── Alerts ────────────────────────────────────────────────
  console.log('\n🚨 Creating alerts...');
  const alertsData = [
    { pharmacyId: pharmacy1.id, medicineId: medMap['Insulin Glargine']?.id, type: 'STOCKOUT_IMMINENT', priority: 'CRITICAL',
      title: '🚨 Critical: Insulin Glargine — City Pharmacy',
      message: 'Only 45 units remaining. At 12 units/day, stock runs out in ~3 days. Order immediately.' },
    { pharmacyId: pharmacy2.id, medicineId: medMap['Metformin']?.id, type: 'STOCKOUT_IMMINENT', priority: 'CRITICAL',
      title: '🚨 Critical: Metformin — HealthPlus Pharmacy',
      message: 'Only 85 units. At 22 units/day, runs out in ~3 days.' },
    { pharmacyId: pharmacy2.id, medicineId: medMap['Cetirizine']?.id, type: 'STOCKOUT_IMMINENT', priority: 'CRITICAL',
      title: '🚨 Critical: Cetirizine — HealthPlus Pharmacy',
      message: 'Only 50 units at 18/day = 2 days left.' },
    { pharmacyId: pharmacy4.id, medicineId: medMap['Insulin Glargine']?.id, type: 'STOCKOUT_IMMINENT', priority: 'CRITICAL',
      title: '🚨 Critical: Insulin Glargine — Green Cross Pharmacy',
      message: 'Only 20 units at 14/day = ~1 day left. Emergency restock needed.' },
    { pharmacyId: pharmacy4.id, medicineId: medMap['Ibuprofen']?.id, type: 'LOW_STOCK', priority: 'HIGH',
      title: '⚠️ High Risk: Ibuprofen — Green Cross Pharmacy',
      message: 'Only 80 units at 40/day = ~2 days left.' },
    { pharmacyId: pharmacy2.id, medicineId: medMap['Amlodipine']?.id, type: 'NEAR_EXPIRY', priority: 'CRITICAL',
      title: '⚠️ Expiring Soon: Amlodipine — HealthPlus',
      message: '200 units expire in 25 days. At 20/day only ~500 can be sold. High waste risk.' },
    { pharmacyId: pharmacy3.id, medicineId: medMap['Omeprazole']?.id, type: 'NEAR_EXPIRY', priority: 'HIGH',
      title: '⚠️ Near Expiry: Omeprazole — MedCare Pharmacy',
      message: '100 units expire in 60 days. Consider redistribution.' },
    { pharmacyId: pharmacy1.id, medicineId: medMap['Paracetamol']?.id, type: 'FAST_MOVING', priority: 'MEDIUM',
      title: '📈 Fast Moving: Paracetamol — City Pharmacy',
      message: 'Sales up 25% in last 14 days. 450 units (~10 days). Consider early restock.' },
    { pharmacyId: pharmacy1.id, medicineId: medMap['Cetirizine']?.id, type: 'EXCESS_STOCK', priority: 'LOW',
      title: '📦 Surplus: Cetirizine — City Pharmacy',
      message: '1,000 units (66-day supply). HealthPlus Pharmacy will run out in 2 days. Transfer recommended.' },
    { pharmacyId: pharmacy3.id, medicineId: medMap['Metformin']?.id, type: 'PURCHASE_RECOMMENDATION', priority: 'MEDIUM',
      title: '📋 Purchase: Metformin — MedCare Pharmacy',
      message: 'AI recommends purchasing 400 units. Current stock covers ~22 days.' },
  ];

  for (const alert of alertsData) {
    if (!alert.medicineId) continue;
    await prisma.alert.create({ data: alert });
  }
  console.log(`  ✅ ${alertsData.length} alerts created`);

  // ── Summary ───────────────────────────────────────────────
  console.log('\n🎉 Demo data loaded!\n');
  console.log('NEW ACCOUNTS ADDED:');
  console.log('  MedCare Manager:    manager3@medcare.com / Manager@123');
  console.log('  MedCare Seller:     seller3@medcare.com / Seller@123');
  console.log('  Green Cross Manager: manager4@greencross.com / Manager@123');
  console.log('  Green Cross Seller:  seller4@greencross.com / Seller@123');
  console.log('\nCRITICAL SHORTAGES:');
  console.log('  🚨 Insulin Glargine: City Pharmacy (~3d), Green Cross (~1d)');
  console.log('  🚨 Metformin: HealthPlus (~3d)');
  console.log('  🚨 Cetirizine: HealthPlus (~2d)');
  console.log('  🚨 Ibuprofen: Green Cross (~2d)');
}

main()
  .catch((e) => { console.error('❌', e.message); process.exit(1); })
  .finally(() => prisma.$disconnect());
