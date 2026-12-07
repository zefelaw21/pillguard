import React, { useState, useEffect, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { batchesAPI, medicinesAPI } from '../../api';
import { useAuth } from '../../context/AuthContext';
import toast from 'react-hot-toast';
import { FiCamera, FiEdit3, FiX, FiCheckCircle } from 'react-icons/fi';

const BatchRegisterPage = () => {
  const { user, isAdmin } = useAuth();

  const [method, setMethod] = useState('manual'); // 'manual' | 'qr'
  const [scannedData, setScannedData] = useState(null); // filled after QR scan

  const [form, setForm] = useState({
    medicineName: '', medicineId: '', expiryDate: '', quantity: '',
    batchNumber: '', costPerUnit: '', notes: '',
  });
  const [medSearch, setMedSearch] = useState('');
  const [medResults, setMedResults] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const scannerRef = useRef(null);
  const scannerRunningRef = useRef(false);

  // ── QR Scanner ───────────────────────────────────────────────
  const startScanner = async () => {
    setCameraError(null);
    setScannedData(null);

    // Step 1: Ask browser for camera permission — this shows the popup
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
      });
    } catch (err) {
      // Set error but keep method='qr' and scanning=true so the camera
      // panel stays visible with the error message + Try Again button
      setScanning(true);
      setMethod('qr');
      setCameraError(
        err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError'
          ? 'Camera permission denied. Tap "Try Again" and allow camera access when prompted.'
          : `Camera unavailable: ${err.message || err}`
      );
      return;
    }

    // Step 2: Permission granted — stop the native stream, switch to QR view
    stream.getTracks().forEach(t => t.stop());
    setScanning(true);
    setMethod('qr');

    // Step 3: Wait until the qr-reader div actually exists in the DOM
    // Poll every 50ms, timeout after 3 seconds
    let el = null;
    for (let i = 0; i < 60; i++) {
      el = document.getElementById('qr-reader');
      if (el) break;
      await new Promise(r => setTimeout(r, 50));
    }

    if (!el) {
      setCameraError('Could not initialize camera view. Please try again.');
      return;
    }

    // Step 4: Start html5-qrcode
    try {
      // Clear any stale instance
      if (scannerRef.current) {
        try { scannerRef.current.clear(); } catch (_) {}
        scannerRef.current = null;
      }
      scannerRunningRef.current = false;

      const html5QrCode = new Html5Qrcode('qr-reader');
      scannerRef.current = html5QrCode;

      const cameras = await Html5Qrcode.getCameras();
      if (!cameras || cameras.length === 0) {
        setCameraError('No camera found on this device.');
        return;
      }

      // Prefer rear camera (last in list on mobile)
      const cameraId = cameras.length > 1 ? cameras[cameras.length - 1].id : cameras[0].id;

      await html5QrCode.start(
        cameraId,
        { fps: 15, qrbox: { width: 250, height: 250 }, aspectRatio: 1.0 },
        (decodedText) => {
          handleQRResult(decodedText);
          stopScanner();
        },
        () => {} // per-frame errors are normal
      );

      scannerRunningRef.current = true;
      setCameraError(null);

    } catch (err) {
      setCameraError(`Failed to open camera: ${err.message || err}`);
      if (scannerRef.current) {
        try { scannerRef.current.clear(); } catch (_) {}
        scannerRef.current = null;
      }
      scannerRunningRef.current = false;
    }
  };

  const stopScanner = () => {
    // Stop html5-qrcode stream
    if (scannerRef.current && scannerRunningRef.current) {
      scannerRef.current.stop()
        .then(() => { scannerRef.current?.clear(); scannerRef.current = null; scannerRunningRef.current = false; })
        .catch(() => { scannerRef.current = null; scannerRunningRef.current = false; });
    } else {
      if (scannerRef.current) { try { scannerRef.current.clear(); } catch (_) {} scannerRef.current = null; }
      scannerRunningRef.current = false;
    }

    // Force-stop ALL active camera tracks the browser may still hold
    // This is what actually turns off the camera light
    navigator.mediaDevices.enumerateDevices().catch(() => {});
    if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
      navigator.mediaDevices.getUserMedia({ video: true })
        .then(stream => { stream.getTracks().forEach(t => t.stop()); })
        .catch(() => {});
    }

    setScanning(false);
    setMethod('manual');
    setCameraError(null);
  };

  useEffect(() => {
    return () => { if (scannerRef.current && scannerRunningRef.current) stopScanner(); };
  }, []);

  // ── QR result — fills form automatically ─────────────────────
  const handleQRResult = (decodedText) => {
    let name = '';
    let expiry = '';
    let batchNumber = '';

    try {
      const json = JSON.parse(decodedText);
      name        = json.name || json.medicineName || json.medicine || '';
      expiry      = json.expiry || json.expiryDate || json.exp || '';
      batchNumber = json.batch || json.batchNumber || json.lot || '';
    } catch {
      if (decodedText.includes(';') || (decodedText.includes(':') && !decodedText.startsWith('http'))) {
        const pairs = {};
        decodedText.split(';').forEach(part => {
          const idx = part.indexOf(':');
          if (idx > -1) {
            const k = part.slice(0, idx).trim().toLowerCase();
            const v = part.slice(idx + 1).trim();
            pairs[k] = v;
          }
        });
        name        = pairs['name'] || pairs['medicine'] || pairs['medicinename'] || '';
        expiry      = pairs['expiry'] || pairs['expirydate'] || pairs['exp'] || '';
        batchNumber = pairs['batch'] || pairs['batchnumber'] || pairs['lot'] || '';
      } else if (decodedText.includes('|')) {
        const parts = decodedText.split('|');
        name   = parts[0]?.trim() || '';
        expiry = parts[1]?.trim() || '';
        batchNumber = parts[2]?.trim() || '';
      } else {
        // Plain text — treat the whole string as the medicine name
        name = decodedText.trim();
      }
    }

    // Normalize date formats to yyyy-MM-dd
    if (expiry) {
      // Handle MM/DD/YYYY
      const slashParts = expiry.split('/');
      if (slashParts.length === 3 && slashParts[2].length === 4) {
        expiry = `${slashParts[2]}-${slashParts[0].padStart(2,'0')}-${slashParts[1].padStart(2,'0')}`;
      }
      // Handle DD-MM-YYYY
      const dashParts = expiry.split('-');
      if (dashParts.length === 3 && dashParts[0].length === 2 && dashParts[2].length === 4) {
        expiry = `${dashParts[2]}-${dashParts[1].padStart(2,'0')}-${dashParts[0].padStart(2,'0')}`;
      }
    }

    if (!name) {
      toast.error('QR code does not contain medicine data. Please enter manually.');
      setMethod('manual');
      return;
    }

    // Store scanned data — will show a summary card, quantity field only
    setScannedData({ name, expiry, batchNumber });
    setForm(f => ({
      ...f,
      medicineName: name,
      medicineId: '',
      expiryDate: expiry,
      batchNumber: batchNumber,
      quantity: '',
    }));
    setMedSearch(name);

    // Auto-search the catalogue for this medicine
    if (name.length >= 2) {
      medicinesAPI.search(name).then(({ data }) => {
        const match = (data.data || []).find(
          m => m.name.toLowerCase() === name.toLowerCase()
        ) || (data.data || [])[0];
        if (match) {
          setForm(f => ({ ...f, medicineId: match.id, medicineName: match.name }));
          setMedSearch(match.name);
        }
      }).catch(() => {});
    }

    toast.success(`✅ Scanned: ${name}${expiry ? ` · Expiry: ${expiry}` : ''}. Enter quantity to register.`);
  };

  // ── Medicine search (manual mode) ────────────────────────────
  const handleMedSearch = async (q) => {
    setMedSearch(q);
    setForm(f => ({ ...f, medicineName: q, medicineId: '' }));
    if (q.length < 2) { setMedResults([]); return; }
    try {
      const { data } = await medicinesAPI.search(q);
      setMedResults(data.data);
    } catch {}
  };

  const selectMed = (med) => {
    setForm(f => ({ ...f, medicineId: med.id, medicineName: med.name }));
    setMedSearch(med.name);
    setMedResults([]);
  };

  // ── Submit ───────────────────────────────────────────────────
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.quantity || parseInt(form.quantity) <= 0) { toast.error('Quantity must be greater than 0'); return; }
    if (!form.expiryDate) { toast.error('Expiry date is required'); return; }
    setSubmitting(true);
    try {
      // pharmacyId is ALWAYS the logged-in user's own pharmacy — no choice given
      await batchesAPI.register({
        medicineId:   form.medicineId   || undefined,
        medicineName: !form.medicineId  ? form.medicineName : undefined,
        pharmacyId:   user?.pharmacyId,
        expiryDate:   form.expiryDate,
        quantity:     parseInt(form.quantity),
        batchNumber:  form.batchNumber  || undefined,
        costPerUnit:  form.costPerUnit  ? parseFloat(form.costPerUnit) : undefined,
        notes:        form.notes        || undefined,
      });
      toast.success('Medicine batch registered successfully');
      setForm({ medicineName: '', medicineId: '', expiryDate: '', quantity: '', batchNumber: '', costPerUnit: '', notes: '' });
      setMedSearch('');
      setScannedData(null);
    } catch {}
    finally { setSubmitting(false); }
  };

  const resetScan = () => {
    setScannedData(null);
    setForm(f => ({ ...f, medicineName: '', medicineId: '', expiryDate: '', batchNumber: '', quantity: '' }));
    setMedSearch('');
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <h1 className="text-2xl font-bold text-gray-900">Register Medicine Stock</h1>

      {/* Who this registers to — info only, no choice */}
      {!scanning && (
        <div className="flex items-center gap-2 text-sm text-gray-500 bg-gray-50 border border-gray-200 px-4 py-2 rounded-lg">
          <span>📦 Registering to:</span>
          <span className="font-semibold text-gray-800">
            {isAdmin ? '🏭 Main Distributor (Your Warehouse)' : `🏥 ${user?.pharmacy?.name || 'Your Pharmacy'}`}
          </span>
        </div>
      )}

      {/* Mode toggle */}
      <div className="flex gap-2">
        <button type="button"
          onClick={() => { stopScanner(); setMethod('manual'); setScannedData(null); }}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            method === 'manual' && !scanning ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 border border-gray-300 hover:bg-gray-50'
          }`}
        >
          <FiEdit3 /> Manual Entry
        </button>
        <button type="button"
          onClick={scanning ? stopScanner : startScanner}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            scanning ? 'bg-red-600 text-white' : 'bg-white text-gray-600 border border-gray-300 hover:bg-gray-50'
          }`}
        >
          {scanning ? <><FiX /> Stop Camera</> : <><FiCamera /> Scan QR Code</>}
        </button>
      </div>

      {/* Camera view */}
      {method === 'qr' && (
        <div className="card p-0 overflow-hidden">
          <div className="bg-gray-900 px-4 py-3 flex items-center justify-between">
            <p className="text-white text-sm font-medium">📷 Point camera at medicine QR code</p>
            <button onClick={stopScanner} className="text-gray-400 hover:text-white">
              <FiX className="w-5 h-5" />
            </button>
          </div>
          {cameraError ? (
            <div className="p-6 text-center">
              <p className="text-red-600 text-sm font-medium mb-4">{cameraError}</p>
              <div className="flex gap-3 justify-center">
                <button onClick={stopScanner} className="btn-secondary text-sm">← Manual Entry</button>
                <button
                  onClick={async () => {
                    setCameraError(null);
                    setScanning(false);
                    setMethod('manual');
                    if (scannerRef.current) { try { scannerRef.current.clear(); } catch (_) {} scannerRef.current = null; }
                    scannerRunningRef.current = false;
                    await new Promise(r => setTimeout(r, 150));
                    startScanner();
                  }}
                  className="btn-primary text-sm"
                >Try Again</button>
              </div>
            </div>
          ) : (
            <div>
              <div id="qr-reader" className="w-full" style={{ minHeight: '300px' }} />
              <p className="text-xs text-gray-500 text-center py-3">
                Name and expiry date will fill automatically after scan
              </p>
            </div>
          )}
        </div>
      )}

      {/* ── After QR scan: show filled summary + quantity only ── */}
      {scannedData && (
        <div className="card border-2 border-emerald-300 bg-emerald-50">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <FiCheckCircle className="text-emerald-600 w-5 h-5" />
              <p className="font-bold text-emerald-800 text-sm">QR Code Scanned Successfully</p>
            </div>
            <button onClick={resetScan} className="text-xs text-gray-500 hover:text-red-500 underline">
              Scan Again
            </button>
          </div>

          {/* Auto-filled fields — read-only display */}
          <div className="grid grid-cols-2 gap-3 mb-4">
            <div className="bg-white border border-emerald-200 rounded-lg p-3">
              <p className="text-xs text-gray-400 mb-0.5">Medicine Name</p>
              <p className="font-semibold text-gray-900 text-sm">{scannedData.name}</p>
              {form.medicineId && <p className="text-xs text-emerald-600 mt-1">✓ Found in catalogue</p>}
            </div>
            <div className="bg-white border border-emerald-200 rounded-lg p-3">
              <p className="text-xs text-gray-400 mb-0.5">Expiry Date</p>
              <p className="font-semibold text-gray-900 text-sm">
                {scannedData.expiry || <span className="text-amber-600">Not found in QR</span>}
              </p>
            </div>
            {scannedData.batchNumber && (
              <div className="bg-white border border-emerald-200 rounded-lg p-3">
                <p className="text-xs text-gray-400 mb-0.5">Batch Number</p>
                <p className="font-semibold text-gray-900 text-sm">{scannedData.batchNumber}</p>
              </div>
            )}
          </div>

          {/* If expiry wasn't in QR, let user enter it */}
          {!scannedData.expiry && (
            <div className="mb-4">
              <label className="label">Expiry Date * <span className="text-amber-600 font-normal">(not found in QR — enter manually)</span></label>
              <input type="date" className="input"
                value={form.expiryDate}
                onChange={e => setForm(f => ({ ...f, expiryDate: e.target.value }))}
                min={new Date().toISOString().split('T')[0]}
                required
              />
            </div>
          )}

          {/* Only quantity is needed */}
          <div className="mb-4">
            <label className="label">Quantity * <span className="text-gray-400 font-normal">(how many units in this batch?)</span></label>
            <input type="number" min="1" className="input text-lg font-semibold"
              placeholder="e.g. 500"
              value={form.quantity}
              onChange={e => setForm(f => ({ ...f, quantity: e.target.value }))}
              autoFocus
              required
            />
          </div>

          <button
            onClick={handleSubmit}
            className="btn-success w-full justify-center py-3 text-base font-bold"
            disabled={submitting || !form.quantity || (!form.expiryDate)}
          >
            {submitting ? 'Registering...' : '✅ Register Batch'}
          </button>
        </div>
      )}

      {/* ── Manual entry form — only when NOT scanning ───────── */}
      {!scannedData && !scanning && (
        <div className="card">
          <h2 className="text-base font-semibold text-gray-900 mb-5">Batch Details</h2>
          <form onSubmit={handleSubmit} className="space-y-4">

            <div className="relative">
              <label className="label">Medicine Name *</label>
              <input className="input" placeholder="Search or type medicine name..."
                value={medSearch}
                onChange={e => handleMedSearch(e.target.value)}
                required autoComplete="off"
              />
              {medResults.length > 0 && (
                <div className="absolute z-10 w-full bg-white border border-gray-200 rounded-lg shadow-lg mt-1 max-h-48 overflow-y-auto">
                  {medResults.map(m => (
                    <button key={m.id} type="button"
                      className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50"
                      onClick={() => selectMed(m)}>
                      {m.name} <span className="text-gray-400 text-xs">{m.category}</span>
                    </button>
                  ))}
                </div>
              )}
              {form.medicineId && <p className="text-xs text-emerald-600 mt-1">✓ Found in catalogue</p>}
              {medSearch && !form.medicineId && medSearch.length > 1 &&
                <p className="text-xs text-amber-600 mt-1">⚠ Not in catalogue — will be added on save</p>}
            </div>

            <div>
              <label className="label">Expiry Date *</label>
              <input type="date" className="input"
                value={form.expiryDate}
                onChange={e => setForm({ ...form, expiryDate: e.target.value })}
                required min={new Date().toISOString().split('T')[0]}
              />
            </div>

            <div>
              <label className="label">Quantity *</label>
              <input type="number" min="1" className="input" placeholder="e.g. 500"
                value={form.quantity}
                onChange={e => setForm({ ...form, quantity: e.target.value })}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Batch Number</label>
                <input className="input" placeholder="Optional"
                  value={form.batchNumber}
                  onChange={e => setForm({ ...form, batchNumber: e.target.value })} />
              </div>
              <div>
                <label className="label">Cost per Unit</label>
                <input type="number" step="0.01" min="0" className="input" placeholder="Optional"
                  value={form.costPerUnit}
                  onChange={e => setForm({ ...form, costPerUnit: e.target.value })} />
              </div>
            </div>

            <div>
              <label className="label">Notes</label>
              <textarea className="input" rows={2} placeholder="Optional notes..."
                value={form.notes}
                onChange={e => setForm({ ...form, notes: e.target.value })} />
            </div>

            <button type="submit" className="btn-primary w-full justify-center py-2.5" disabled={submitting}>
              {submitting ? 'Registering...' : 'Register Batch'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

export default BatchRegisterPage;
