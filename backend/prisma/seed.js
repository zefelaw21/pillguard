/**
 * Seed script: creates the admin user, a distributor pharmacy,
 * two sample pharmacies, and 10 common medicines.
 * Run: node prisma/seed.js
 */
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database...');

  // 1. Distributor pharmacy (represents the main distributor's stock)
  const distributor = await prisma.pharmacy.upsert({
    where: { id: 'distributor-main' },
    update: {},
    create: {
      id: 'distributor-main',
      name: 'Main Distributor',
      address: 'Central Warehouse, Distribution Center',
      phone: '+1-000-000-0000',
    },
  });
  console.log(`✅ Distributor pharmacy: ${distributor.name}`);

  // 2. Admin user
  const adminPw = await bcrypt.hash('Admin@123', 12);
  const admin = await prisma.user.upsert({
    where: { email: 'admin@pillguard.com' },
    update: {},
    create: {
      name: 'System Admin',
      email: 'admin@pillguard.com',
      password: adminPw,
      role: 'ADMIN',
      pharmacyId: distributor.id,
    },
  });
  console.log(`✅ Admin user: ${admin.email} / Admin@123`);

  // 3. Two sample pharmacies
  const pharmacy1 = await prisma.pharmacy.upsert({
    where: { id: 'pharmacy-001' },
    update: {},
    create: { id: 'pharmacy-001', name: 'City Pharmacy', address: '12 Main Street', phone: '+1-111-111-1111' },
  });
  const pharmacy2 = await prisma.pharmacy.upsert({
    where: { id: 'pharmacy-002' },
    update: {},
    create: { id: 'pharmacy-002', name: 'HealthPlus Pharmacy', address: '45 Oak Avenue', phone: '+1-222-222-2222' },
  });
  console.log(`✅ Pharmacies: ${pharmacy1.name}, ${pharmacy2.name}`);

  // 4. Pharmacy managers
  const mgr1pw = await bcrypt.hash('Manager@123', 12);
  const manager1 = await prisma.user.upsert({
    where: { email: 'manager1@citypharmacy.com' },
    update: {},
    create: {
      name: 'Alice Manager',
      email: 'manager1@citypharmacy.com',
      password: mgr1pw,
      role: 'PHARMACY_MANAGER',
      pharmacyId: pharmacy1.id,
    },
  });
  const manager2 = await prisma.user.upsert({
    where: { email: 'manager2@healthplus.com' },
    update: {},
    create: {
      name: 'Bob Manager',
      email: 'manager2@healthplus.com',
      password: mgr1pw,
      role: 'PHARMACY_MANAGER',
      pharmacyId: pharmacy2.id,
    },
  });
  console.log(`✅ Managers: ${manager1.email}, ${manager2.email} / Manager@123`);

  // 5. Sellers
  const sellerPw = await bcrypt.hash('Seller@123', 12);
  const seller1 = await prisma.user.upsert({
    where: { email: 'seller1@citypharmacy.com' },
    update: {},
    create: {
      name: 'Carol Seller',
      email: 'seller1@citypharmacy.com',
      password: sellerPw,
      role: 'SELLER',
      pharmacyId: pharmacy1.id,
    },
  });
  console.log(`✅ Seller: ${seller1.email} / Seller@123`);

  // 6. Medicine catalogue
  const medicines = [
    { name: 'Paracetamol', genericName: 'Acetaminophen', category: 'Analgesic', unit: 'tablets' },
    { name: 'Amoxicillin', genericName: 'Amoxicillin', category: 'Antibiotic', unit: 'capsules' },
    { name: 'Metformin', genericName: 'Metformin HCl', category: 'Antidiabetic', unit: 'tablets' },
    { name: 'Insulin Glargine', genericName: 'Insulin', category: 'Antidiabetic', unit: 'vials' },
    { name: 'Amlodipine', genericName: 'Amlodipine Besylate', category: 'Antihypertensive', unit: 'tablets' },
    { name: 'Omeprazole', genericName: 'Omeprazole', category: 'Antacid', unit: 'capsules' },
    { name: 'Cetirizine', genericName: 'Cetirizine HCl', category: 'Antihistamine', unit: 'tablets' },
    { name: 'Azithromycin', genericName: 'Azithromycin', category: 'Antibiotic', unit: 'tablets' },
    { name: 'Ibuprofen', genericName: 'Ibuprofen', category: 'Anti-inflammatory', unit: 'tablets' },
    { name: 'Atorvastatin', genericName: 'Atorvastatin', category: 'Statin', unit: 'tablets' },
  ];

  for (const med of medicines) {
    await prisma.medicine.upsert({
      where: { name: med.name },
      update: {},
      create: med,
    });
  }
  console.log(`✅ ${medicines.length} medicines added to catalogue`);

  console.log('\n🎉 Seed complete!\n');
  console.log('Login credentials:');
  console.log('  Admin:   admin@pillguard.com / Admin@123');
  console.log('  Manager1: manager1@citypharmacy.com / Manager@123');
  console.log('  Manager2: manager2@healthplus.com / Manager@123');
  console.log('  Seller:  seller1@citypharmacy.com / Seller@123');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
