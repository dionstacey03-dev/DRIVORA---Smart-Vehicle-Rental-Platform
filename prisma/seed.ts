import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding DRIVORA Sri Lanka fleet database...');

  const categoriesData = [
    { slug: 'suv', name: 'Expedition SUV', description: 'All-terrain capability for hill country passes and national parks.', sortOrder: 1 },
    { slug: 'electric', name: 'Electric Executive', description: 'Zero-emission grand touring across Colombo and Southern Expressway.', sortOrder: 2 },
    { slug: 'hybrid', name: 'Hybrid Sedan', description: 'Refined fuel-efficient sedans for effortless inter-city travel.', sortOrder: 3 },
    { slug: 'tourer', name: 'Luxury Tourer', description: 'Spacious multi-passenger cabin for family circuits and airport transfers.', sortOrder: 4 },
    { slug: 'coastal', name: 'Coastal Two-Wheel', description: 'Agile scooters tailored for Galle Fort, Weligama, and Ahangama lanes.', sortOrder: 5 },
  ];

  const categories = new Map<string, string>();
  for (const cat of categoriesData) {
    const record = await prisma.vehicleCategory.upsert({
      where: { slug: cat.slug },
      update: cat,
      create: cat,
    });
    categories.set(cat.slug, record.id);
  }

  const locationsData = [
    {
      code: 'CMB-BIA',
      name: 'Bandaranaike International Airport Hub',
      city: 'Katunayake',
      district: 'Gampaha',
      address: 'Arrival Concourse Bay 04, Canada Friendship Rd, Katunayake',
      lat: 7.1808,
      lng: 79.8841,
      openingHours: '24 Hours',
    },
    {
      code: 'CMB-03',
      name: 'Colombo 03 Galle Face Lounge',
      city: 'Colombo',
      district: 'Colombo',
      address: '42 Galle Road, Kollupitiya, Colombo 00300',
      lat: 6.9125,
      lng: 79.8487,
      openingHours: '06:30 - 22:00',
    },
    {
      code: 'KDY-01',
      name: 'Kandy Peradeniya Pavilion',
      city: 'Kandy',
      district: 'Kandy',
      address: '118 Peradeniya Road, Kandy 20000',
      lat: 7.2816,
      lng: 80.6219,
      openingHours: '07:00 - 20:00',
    },
    {
      code: 'GAL-01',
      name: 'Galle Fort Heritage Bay',
      city: 'Galle',
      district: 'Galle',
      address: '19 Lighthouse Street, Galle Fort 80000',
      lat: 6.0267,
      lng: 80.2170,
      openingHours: '07:00 - 21:00',
    },
    {
      code: 'ELL-01',
      name: 'Ella Highland Depot',
      city: 'Ella',
      district: 'Badulla',
      address: '24 Passara Road, Ella 90090',
      lat: 6.8667,
      lng: 81.0466,
      openingHours: '07:30 - 19:30',
    },
  ];

  const locations = new Map<string, string>();
  for (const loc of locationsData) {
    const record = await prisma.location.upsert({
      where: { code: loc.code },
      update: loc,
      create: loc,
    });
    locations.set(loc.code, record.id);
  }

  const vehiclesData = [
    {
      plateNumber: 'WP CBH-4410',
      vin: 'DRV-LK-2025-SUV-001',
      make: 'Land Rover',
      model: 'Defender 110 Expedition',
      year: 2025,
      transmission: 'AUTOMATIC' as const,
      fuelType: 'DIESEL' as const,
      seats: 7,
      luggageCapacity: 5,
      dailyRateLkr: 46500,
      securityDepositLkr: 75000,
      mileageKm: 18400,
      categorySlug: 'suv',
      locationCode: 'CMB-BIA',
      features: ['All-Wheel Drive', 'Terrain Response', 'Apple CarPlay', '360° Camera', 'Cooler Box'],
      description: 'Prepared for Sri Lanka’s Knuckles range, Wilpattu tracks, and southern coastal highways with elevated clearance and seven full seats.',
      isFeatured: true,
      imageUrl: '/src/assets/images/vehicle_defender_expedition_1795752071243.jpg',
      altText: 'Land Rover Defender 110 Expedition parked on travertine stone',
    },
    {
      plateNumber: 'WP CBK-8802',
      vin: 'DRV-LK-2025-EV-002',
      make: 'Lucid / Polestar',
      model: 'Air Touring Executive EV',
      year: 2025,
      transmission: 'AUTOMATIC' as const,
      fuelType: 'ELECTRIC' as const,
      seats: 5,
      luggageCapacity: 3,
      dailyRateLkr: 38000,
      securityDepositLkr: 60000,
      mileageKm: 9200,
      categorySlug: 'electric',
      locationCode: 'CMB-03',
      features: ['580km Range', 'Fast DC Charge Card', 'Acoustic Glass', 'Adaptive Cruise', 'Ventilated Seats'],
      description: 'Whisper-quiet electric grand tourer calibrated for Colombo executive travel and expressway runs down to Galle.',
      isFeatured: true,
      imageUrl: '/src/assets/images/vehicle_executive_electric_1795752072221.jpg',
      altText: 'Metallic silver electric executive sedan at tropical glass pavilion',
    },
    {
      plateNumber: 'WP CAE-9120',
      vin: 'DRV-LK-2024-HYB-003',
      make: 'Lexus',
      model: 'ES 300h Hybrid',
      year: 2024,
      transmission: 'AUTOMATIC' as const,
      fuelType: 'HYBRID' as const,
      seats: 5,
      luggageCapacity: 3,
      dailyRateLkr: 29500,
      securityDepositLkr: 50000,
      mileageKm: 24100,
      categorySlug: 'hybrid',
      locationCode: 'CMB-BIA',
      features: ['Self-Charging Hybrid', 'Mark Levinson Audio', 'Rear Sunshade', 'Dual-Zone Climate', 'Lane Keep Assist'],
      description: 'Refined petrol-electric efficiency delivering over 20 km/L across Sri Lanka’s expressways and hill climbs.',
      isFeatured: true,
      imageUrl: '/src/assets/images/vehicle_hybrid_sedan_1795752072061.jpg',
      altText: 'Pearl white Lexus ES 300h Hybrid sedan on architectural driveway',
    },
    {
      plateNumber: 'CP KBF-3018',
      vin: 'DRV-LK-2025-TRR-004',
      make: 'Mercedes-Benz',
      model: 'V-Class Highland Tourer',
      year: 2025,
      transmission: 'AUTOMATIC' as const,
      fuelType: 'DIESEL' as const,
      seats: 8,
      luggageCapacity: 7,
      dailyRateLkr: 42000,
      securityDepositLkr: 65000,
      mileageKm: 15800,
      categorySlug: 'tourer',
      locationCode: 'KDY-01',
      features: ['Captain Lounge Seats', 'Power Sliding Doors', 'Rear Climate Control', 'USB-C Every Row', 'Privacy Glass'],
      description: 'Executive eight-seat touring cabin built for multi-generational circuits through Kandy, Nuwara Eliya, and Ella.',
      isFeatured: true,
      imageUrl: '/src/assets/images/vehicle_luxury_tourer_1795752072935.jpg',
      altText: 'Metallic silver luxury passenger tourer van at highland retreat',
    },
    {
      plateNumber: 'SP GBB-1140',
      vin: 'DRV-LK-2025-SCT-005',
      make: 'Vespa',
      model: 'Primavera 150 Coastal',
      year: 2025,
      transmission: 'AUTOMATIC' as const,
      fuelType: 'PETROL' as const,
      seats: 2,
      luggageCapacity: 1,
      dailyRateLkr: 6800,
      securityDepositLkr: 15000,
      mileageKm: 4300,
      categorySlug: 'coastal',
      locationCode: 'GAL-01',
      features: ['2 Certified Helmets', 'ABS Front Brake', 'Under-Seat Storage', 'USB Port', 'Phone Mount'],
      description: 'Effortless cobblestone and coastal lane mobility around Galle Fort, Unawatuna, and Weligama surf breaks.',
      isFeatured: true,
      imageUrl: '/src/assets/images/vehicle_coastal_scooter_1795752073337.jpg',
      altText: 'Matte sage-green Vespa scooter in Galle Fort courtyard',
    },
    {
      plateNumber: 'WP CBJ-7721',
      vin: 'DRV-LK-2025-SUV-006',
      make: 'Range Rover',
      model: 'Autobiography Coastal',
      year: 2025,
      transmission: 'AUTOMATIC' as const,
      fuelType: 'HYBRID' as const,
      seats: 5,
      luggageCapacity: 4,
      dailyRateLkr: 54000,
      securityDepositLkr: 90000,
      mileageKm: 11200,
      categorySlug: 'suv',
      locationCode: 'GAL-01',
      features: ['Air Suspension', 'Meridian Signature Sound', 'Panoramic Roof', 'Heads-Up Display', 'Chauffeur Ready'],
      description: 'Flagship southern coast grand tourer combining effortless air-suspension comfort with commanding highway presence.',
      isFeatured: false,
      imageUrl: '/src/assets/images/hero_drivora_coast_1795752070510.jpg',
      altText: 'Matte black Range Rover overlooking Sri Lanka southern coast',
    },
  ];

  const oneYearLater = new Date(Date.now() + 365 * 86400000);
  for (const v of vehiclesData) {
    const categoryId = categories.get(v.categorySlug)!;
    const locationId = locations.get(v.locationCode)!;
    const existing = await prisma.vehicle.findUnique({ where: { plateNumber: v.plateNumber } });

    if (!existing) {
      await prisma.vehicle.create({
        data: {
          plateNumber: v.plateNumber,
          vin: v.vin,
          make: v.make,
          model: v.model,
          year: v.year,
          transmission: v.transmission,
          fuelType: v.fuelType,
          seats: v.seats,
          luggageCapacity: v.luggageCapacity,
          dailyRateLkr: v.dailyRateLkr,
          securityDepositLkr: v.securityDepositLkr,
          mileageKm: v.mileageKm,
          status: 'AVAILABLE',
          categoryId,
          locationId,
          features: v.features,
          description: v.description,
          isFeatured: v.isFeatured,
          images: {
            create: [
              {
                url: v.imageUrl,
                altText: v.altText,
                isPrimary: true,
                sortOrder: 0,
              },
            ],
          },
          complianceDocs: {
            create: [
              {
                docType: 'INSURANCE',
                title: 'Comprehensive Commercial Rental Policy',
                referenceNumber: `INS-${v.vin.slice(-5)}`,
                issuedAt: new Date(),
                expiresAt: oneYearLater,
                status: 'VALID',
              },
              {
                docType: 'REVENUE_LICENCE',
                title: 'Sri Lanka DMT Annual Revenue Licence',
                referenceNumber: `RL-${v.vin.slice(-5)}`,
                issuedAt: new Date(),
                expiresAt: oneYearLater,
                status: 'VALID',
              },
            ],
          },
        },
      });
    }
  }

  const extrasData = [
    { code: 'CHAUFFEUR', name: 'SLTDA Licensed Chauffeur', description: 'English-speaking tourist board certified driver (per day)', pricePerDayLkr: 6500, isFlatFee: false },
    { code: 'POCKET_WIFI', name: '4G Unlimited Pocket Wi-Fi', description: 'Dialog 4G LTE router with island-wide coverage', pricePerDayLkr: 1400, isFlatFee: false },
    { code: 'CHILD_SEAT', name: 'ISOFIX Child Safety Seat', description: 'Forward or rear-facing ECE R44/04 certified seat', pricePerDayLkr: 1200, isFlatFee: false },
    { code: 'ZERO_EXCESS', name: 'Zero-Excess Collision Waiver', description: 'Reduces collision deductible to LKR 0 across Sri Lanka', pricePerDayLkr: 3200, isFlatFee: false },
    { code: 'SURF_RACK', name: 'Soft Roof Rack & Tie-Downs', description: 'Padded surfboard or luggage carrier installation', pricePerDayLkr: 4500, isFlatFee: true },
  ];

  for (const ext of extrasData) {
    await prisma.extra.upsert({
      where: { code: ext.code },
      update: ext,
      create: ext,
    });
  }

  const existingRules = await prisma.pricingRule.count();
  if (existingRules === 0) {
    await prisma.pricingRule.createMany({
      data: [
        { name: 'Standard Daily Rate', ruleType: 'LONG_TERM', minDays: 1, discountPercent: 0, weekendSurchargePercent: 0, chauffeurDailyLkr: 6500, priority: 10, isActive: true },
        { name: 'Weekly Circuit (7+ Days)', ruleType: 'LONG_TERM', minDays: 7, discountPercent: 10, weekendSurchargePercent: 0, chauffeurDailyLkr: 6500, priority: 20, isActive: true },
        { name: 'Extended Island Tour (14+ Days)', ruleType: 'LONG_TERM', minDays: 14, discountPercent: 18, weekendSurchargePercent: 0, chauffeurDailyLkr: 6000, priority: 30, isActive: true },
        { name: 'DRIVORA Island Welcome Promo', ruleType: 'PROMO', promoCode: 'ISLAND10', minDays: 1, discountPercent: 10, weekendSurchargePercent: 0, chauffeurDailyLkr: 6500, priority: 40, isActive: true },
      ],
    });
  }

  const defaultConfigs: Array<{ key: string; valueJson: object }> = [
    {
      key: 'insurance',
      valueJson: {
        isCompanyApproved: false,
        draftNotice: 'Draft Protection Policy — Pending formal approval and underwriting sign-off by DRIVORA Mobility (Pvt) Ltd.',
        plans: [
          {
            code: 'BASIC_THIRD_PARTY',
            name: 'Standard Sri Lanka Statutory Coverage',
            dailyFeeLkr: 0,
            excessLkr: 75000,
            depositReductionLkr: 0,
            inclusions: ['Third-party bodily injury & property statutory limits', 'Standard road accident reporting'],
            exclusions: ['Underbody, tyre sidewall, and flood immersion outside paved roads', 'Unlisted drivers'],
            claimSteps: ['Ensure occupant safety and contact 119 / Sri Lanka Police if required', 'Submit incident report in DRIVORA portal within 2 hours', 'Provide inspection & police report reference'],
          },
          {
            code: 'COMPREHENSIVE_PLUS',
            name: 'Reduced-Excess Island Shield (Draft)',
            dailyFeeLkr: 2400,
            excessLkr: 25000,
            depositReductionLkr: 15000,
            inclusions: ['Collision damage excess capped at LKR 25,000', 'Windscreen & minor glass cover'],
            exclusions: ['Off-road safari misuse or DUI violations', 'Lost smart keys'],
            claimSteps: ['Log incident & upload scene photos in DRIVORA portal', 'Await claims coordinator assessment'],
          },
        ],
      },
    },
    {
      key: 'roadside',
      valueJson: {
        configured: false,
        dispatchNotice: 'External live 24/7 dispatch phone integration is not yet configured. Requests are logged to DRIVORA Fleet Operations.',
        emergencyGuidance: 'For life-threatening emergencies in Sri Lanka dial Police (119) or Ambulance (1990).',
        companySupportEmail: 'support@drivora.lk',
        companySupportPhone: null,
        responseWindowNote: 'Operations staff review requests inline during active service hours.',
      },
    },
    {
      key: 'deliveryRates',
      valueJson: {
        HUB: 0,
        AIRPORT_BIA: 4500,
        HOTEL: 3500,
        TOURIST_SPOT: 5500,
        CUSTOM_ADDRESS: 6000,
        MEET_AND_GREET_FEE_LKR: 2000,
      },
    },
    {
      key: 'loyalty',
      valueJson: {
        pointsPer1000Lkr: 10,
        pointValueLkr: 25,
        referralBonusPoints: 250,
        tiers: [
          { tier: 'MEMBER', label: 'DRIVORA Member', minLifetimePoints: 0, earnMultiplier: 1.0 },
          { tier: 'PLUS', label: 'DRIVORA Plus', minLifetimePoints: 500, earnMultiplier: 1.2 },
          { tier: 'PREMIUM', label: 'DRIVORA Premium', minLifetimePoints: 1500, earnMultiplier: 1.5 },
          { tier: 'ELITE', label: 'DRIVORA Elite', minLifetimePoints: 3500, earnMultiplier: 2.0 },
        ],
      },
    },
    {
      key: 'eligibility',
      valueJson: {
        SRI_LANKAN: ['Valid Sri Lanka Driving Licence (DMT)', 'National Identity Card (NIC) or Passport', 'Local emergency contact'],
        FOREIGN: ['Valid Home Country Licence + AAC/IAA International Driving Permit (IDP)', 'Valid Passport + Sri Lanka entry stamp/visa page', 'Local hotel or Sri Lanka contact'],
      },
    },
    {
      key: 'currency',
      valueJson: {
        baseCurrency: 'LKR',
        ratesConfigured: false,
        providerName: 'Unconfigured',
        updatedAt: null,
        ratesFromLkr: {},
      },
    },
  ];

  for (const cfg of defaultConfigs) {
    await prisma.businessConfig.upsert({
      where: { key: cfg.key },
      update: {},
      create: cfg,
    });
  }

  console.log('DRIVORA seed completed.');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
