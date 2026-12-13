import { RecordStatus, HandoverType, HandoverMode, HandoverStatus } from "@prisma/client";
import { prisma as db } from "../src/lib/prisma.ts";

export async function seedProductionData() {
  console.log("==================================================");
  console.log("STARTING CLEAN PRODUCTION REAL DATA SEEDING");
  console.log("==================================================");

  // 1. Verify required users exist
  const admin = await db.user.findFirst({ where: { email: "admin@orbit.com" } });
  const sadia = await db.user.findFirst({ where: { email: "sadia@orbit.com" } });
  const tariq = await db.user.findFirst({ where: { email: "tariq@orbit.com" } });
  const accountant = await db.user.findFirst({ where: { email: "accountant@orbit.com" } });
  const office = await db.office.findFirst({ where: { code: "DHK-HO" } }) || await db.office.findFirst();

  if (!office) throw new Error("Office record missing! Run core seed first.");

  console.log("System Users verified:", {
    admin: admin?.name,
    sadia: sadia?.name,
    tariq: tariq?.name,
    accountant: accountant?.name,
  });

  // 2. Clean out old transactional data in correct relational order
  console.log("Cleaning old transactional/demo data...");

  await db.passportHandoverItem.deleteMany();
  await db.passportHandover.deleteMany();

  await db.passportProcess.deleteMany();
  await db.medicalProcess.deleteMany();
  await db.mofaProcess.deleteMany();
  await db.takamulProcess.deleteMany();
  await db.biometricProcess.deleteMany();
  await db.policeClearance.deleteMany();
  await db.visaProcess.deleteMany();
  await db.manpowerProcess.deleteMany();
  await db.reprocessRequest.deleteMany();
  await db.holdReturn.deleteMany();
  await db.workflowEvent.deleteMany();
  await db.fileStatusHistory.deleteMany();
  await db.fileAssignment.deleteMany();
  await db.flightPassenger.deleteMany();

  await db.refund.deleteMany();
  await db.paymentReceipt.deleteMany();
  await db.paymentItem.deleteMany();
  await db.payment.deleteMany();

  await db.documentVerification.deleteMany();
  await db.documentVersion.deleteMany();
  await db.documentHistory.deleteMany();
  await db.document.deleteMany();

  await db.interviewAssessment.deleteMany();
  await db.interview.deleteMany();

  await db.followUp.deleteMany();
  await db.callRecord.deleteMany();
  await db.workCall.deleteMany();

  await db.candidatePhone.deleteMany();
  await db.candidateEducation.deleteMany();
  await db.candidateExperience.deleteMany();

  await db.processingFile.deleteMany();
  await db.candidate.deleteMany();
  await db.agent.deleteMany();

  console.log("Old transactional demo data successfully cleared!");

  // 3. Create Real Agencies (Channel Partners)
  console.log("Creating Realistic Channel Partners & Manpower Agencies...");
  const agentsData = [
    {
      code: "AGT-101",
      name: "Green Delta Manpower & Travels",
      contactPerson: "Haji Abdul Motaleb",
      phone: "01711987654",
      email: "greendelta.recruitment@gmail.com",
      address: "Suite 402, Paltan Tower, Purana Paltan, Dhaka",
      country: "Bangladesh",
      agreementKey: "AGR-GD-2026",
      status: "Active",
    },
    {
      code: "AGT-102",
      name: "Eastern Overseas Recruiting Ltd.",
      contactPerson: "Engr. M. A. Kashem",
      phone: "01819345678",
      email: "eastern.overseas.bd@gmail.com",
      address: "Agrabad Commercial Area, Chittagong",
      country: "Bangladesh",
      agreementKey: "AGR-EO-2026",
      status: "Active",
    },
    {
      code: "AGT-103",
      name: "Al-Madina International Travels",
      contactPerson: "Md. Delwar Hossain",
      phone: "01914567890",
      email: "almadina.travels.bd@gmail.com",
      address: "Zindabazar, Sylhet Sadar, Sylhet",
      country: "Bangladesh",
      agreementKey: "AGR-AM-2026",
      status: "Active",
    },
    {
      code: "AGT-104",
      name: "Sonali Express Manpower Network",
      contactPerson: "Md. Shamsul Haque",
      phone: "01715678901",
      email: "sonali.express.bd@gmail.com",
      address: "Kandirpar, Comilla Sadar, Comilla",
      country: "Bangladesh",
      agreementKey: "AGR-SE-2026",
      status: "Active",
    },
  ];

  const createdAgents: Record<string, any> = {};
  for (const a of agentsData) {
    createdAgents[a.name] = await db.agent.create({ data: a });
  }

  // 4. Create Realistic Candidates and Processing Files
  console.log("Creating Realistic Candidates, Files, Documents and Workflows...");

  type CandidateSeed = {
    candidateNo: string;
    fileNo: string;
    fullName: string;
    phone: string;
    passportNo: string;
    nationalId: string;
    dob: Date;
    district: string;
    profession: string;
    country: string;
    company: string;
    agentName?: string;
    source: string;
    assignedToId?: string | null;
    stage: string;
    fileStatus?: RecordStatus;
    packageCost: number;
    depositAmount: number;
    hasPassportScan: boolean;
    medicalResult?: "FIT" | "UNFIT" | "Pending";
    mofaNumber?: string;
    takamulNumber?: string;
    policeAppNo?: string;
    visaNumber?: string;
  };

  const seedCandidates: CandidateSeed[] = [
    // --- TARIQ HASAN DESK (5 Candidates) ---
    {
      candidateNo: "CAN-260101",
      fileNo: "FILE-KSA-101",
      fullName: "Md. Shakil Ahmed",
      phone: "01712345671",
      passportNo: "A09821435",
      nationalId: "19962692011012341",
      dob: new Date("1996-05-14"),
      district: "Dhaka",
      profession: "Electrician",
      country: "Saudi Arabia",
      company: "Nesma & Partners",
      agentName: "Green Delta Manpower & Travels",
      source: "Green Delta Manpower & Travels",
      assignedToId: tariq?.id,
      stage: "Medical",
      packageCost: 350000,
      depositAmount: 50000,
      hasPassportScan: true,
      medicalResult: "FIT",
    },
    {
      candidateNo: "CAN-260102",
      fileNo: "FILE-KSA-102",
      fullName: "Mohammad Faruk Hossain",
      phone: "01819876541",
      passportNo: "B01827364",
      nationalId: "19941912015012342",
      dob: new Date("1994-11-20"),
      district: "Chittagong",
      profession: "Pipe Fitter",
      country: "Saudi Arabia",
      company: "Saudi Binladen Group",
      agentName: "Eastern Overseas Recruiting Ltd.",
      source: "Eastern Overseas Recruiting Ltd.",
      assignedToId: tariq?.id,
      stage: "Police Clearance",
      packageCost: 350000,
      depositAmount: 100000,
      hasPassportScan: true,
      medicalResult: "FIT",
      mofaNumber: "MOFA-8829143",
      policeAppNo: "PCC-DHK-2026-9812",
    },
    {
      candidateNo: "CAN-260103",
      fileNo: "FILE-KSA-103",
      fullName: "Kamrul Islam",
      phone: "01912345678",
      passportNo: "A07654321",
      nationalId: "19973312018012343",
      dob: new Date("1997-03-08"),
      district: "Mymensingh",
      profession: "Plumber",
      country: "Saudi Arabia",
      company: "Almarai",
      agentName: "Green Delta Manpower & Travels",
      source: "Green Delta Manpower & Travels",
      assignedToId: tariq?.id,
      stage: "Passport Entry",
      packageCost: 350000,
      depositAmount: 0,
      hasPassportScan: true,
    },
    {
      candidateNo: "CAN-260104",
      fileNo: "FILE-DXB-104",
      fullName: "Shahadat Hossain",
      phone: "01612345679",
      passportNo: "B02345678",
      nationalId: "19954712019012344",
      dob: new Date("1995-09-17"),
      district: "Comilla",
      profession: "Welder",
      country: "Dubai",
      company: "Al Baik",
      source: "Direct Walk-in",
      assignedToId: tariq?.id,
      stage: "Medical",
      packageCost: 300000,
      depositAmount: 40000,
      hasPassportScan: true,
      medicalResult: "FIT",
    },
    {
      candidateNo: "CAN-260105",
      fileNo: "FILE-KSA-105",
      fullName: "Md. Jahidul Karim",
      phone: "01719876123",
      passportNo: "A04561234",
      nationalId: "19932112019012345",
      dob: new Date("1993-07-22"),
      district: "Brahmanbaria",
      profession: "Heavy Driver",
      country: "Saudi Arabia",
      company: "Keeta Saudi Arabia",
      agentName: "Eastern Overseas Recruiting Ltd.",
      source: "Eastern Overseas Recruiting Ltd.",
      assignedToId: tariq?.id,
      stage: "Takamul",
      packageCost: 350000,
      depositAmount: 80000,
      hasPassportScan: true,
      medicalResult: "FIT",
      mofaNumber: "MOFA-7712901",
      takamulNumber: "TKM-2026-4412",
    },

    // --- SADIA ISLAM DESK (5 Candidates) ---
    {
      candidateNo: "CAN-260106",
      fileNo: "FILE-KSA-106",
      fullName: "Md. Al-Amin Mia",
      phone: "01714567892",
      passportNo: "A08765432",
      nationalId: "19985912013012345",
      dob: new Date("1998-01-10"),
      district: "Tangail",
      profession: "Steel Fixer",
      country: "Saudi Arabia",
      company: "Nesma & Partners",
      agentName: "Al-Madina International Travels",
      source: "Al-Madina International Travels",
      assignedToId: sadia?.id,
      stage: "Visa Stamping",
      packageCost: 350000,
      depositAmount: 220000,
      hasPassportScan: true,
      medicalResult: "FIT",
      mofaNumber: "MOFA-9912041",
      takamulNumber: "TKM-2026-8812",
      policeAppNo: "PCC-TNG-2026-3312",
      visaNumber: "1304918274",
    },
    {
      candidateNo: "CAN-260107",
      fileNo: "FILE-KSA-107",
      fullName: "Zakir Hossain",
      phone: "01812345673",
      passportNo: "B03456789",
      nationalId: "19932812017012346",
      dob: new Date("1993-12-05"),
      district: "Noakhali",
      profession: "Mason",
      country: "Saudi Arabia",
      company: "Saudi Binladen Group",
      agentName: "Eastern Overseas Recruiting Ltd.",
      source: "Eastern Overseas Recruiting Ltd.",
      assignedToId: sadia?.id,
      stage: "MOFA",
      packageCost: 350000,
      depositAmount: 90000,
      hasPassportScan: true,
      medicalResult: "FIT",
      mofaNumber: "MOFA-6644192",
    },
    {
      candidateNo: "CAN-260108",
      fileNo: "FILE-OMN-108",
      fullName: "Md. Mizanur Rahman",
      phone: "01915678904",
      passportNo: "A06543210",
      nationalId: "19967212016012347",
      dob: new Date("1996-08-19"),
      district: "Sylhet",
      profession: "Electrician",
      country: "Oman",
      company: "Lulu Hypermarket",
      agentName: "Sonali Express Manpower Network",
      source: "Sonali Express Manpower Network",
      assignedToId: sadia?.id,
      stage: "Medical",
      packageCost: 320000,
      depositAmount: 60000,
      hasPassportScan: true,
      medicalResult: "FIT",
    },
    {
      candidateNo: "CAN-260109",
      fileNo: "FILE-DXB-109",
      fullName: "Tanvir Hasan",
      phone: "01614567895",
      passportNo: "B04567890",
      nationalId: "19998112014012348",
      dob: new Date("1999-04-25"),
      district: "Gazipur",
      profession: "Cleaner",
      country: "Dubai",
      company: "Nesto Supermarket",
      agentName: "Al-Madina International Travels",
      source: "Al-Madina International Travels",
      assignedToId: sadia?.id,
      stage: "OFFER_LETTER",
      packageCost: 300000,
      depositAmount: 30000,
      hasPassportScan: true,
    },
    {
      candidateNo: "CAN-260110",
      fileNo: "FILE-QAT-110",
      fullName: "Md. Rubel Hossain",
      phone: "01716789016",
      passportNo: "A05432109",
      nationalId: "19959312012012349",
      dob: new Date("1995-02-14"),
      district: "Bogura",
      profession: "AC Technician",
      country: "Qatar",
      company: "Al Mabani",
      source: "Website Referral",
      assignedToId: sadia?.id,
      stage: "Passport Entry",
      packageCost: 340000,
      depositAmount: 25000,
      hasPassportScan: true,
    },

    // --- UNASSIGNED POOL (2 Candidates) ---
    {
      candidateNo: "CAN-260111",
      fileNo: "FILE-KSA-111",
      fullName: "Md. Sohel Rana",
      phone: "01817890127",
      passportNo: "A03214567",
      nationalId: "19971412011012350",
      dob: new Date("1997-10-30"),
      district: "Rangpur",
      profession: "Bike Rider",
      country: "Saudi Arabia",
      company: "Keeta Saudi Arabia",
      agentName: "Green Delta Manpower & Travels",
      source: "Green Delta Manpower & Travels",
      assignedToId: null,
      stage: "Passport Entry",
      packageCost: 350000,
      depositAmount: 0,
      hasPassportScan: true,
    },
    {
      candidateNo: "CAN-260112",
      fileNo: "FILE-DXB-112",
      fullName: "Abdul Halim",
      phone: "01918901238",
      passportNo: "B06543210",
      nationalId: "19943512010012351",
      dob: new Date("1994-06-18"),
      district: "Kishoreganj",
      profession: "Packaging Worker",
      country: "Dubai",
      company: "Lulu Hypermarket",
      agentName: "Sonali Express Manpower Network",
      source: "Sonali Express Manpower Network",
      assignedToId: null,
      stage: "Passport Entry",
      packageCost: 300000,
      depositAmount: 0,
      hasPassportScan: true,
    },
  ];

  const createdCandidates: Record<string, any> = {};
  const createdFiles: Record<string, any> = {};

  let payIndex = 1;
  for (const c of seedCandidates) {
    const candidate = await db.candidate.create({
      data: {
        candidateNo: c.candidateNo,
        registrationNo: `REG-${c.candidateNo.replace("CAN-", "")}`,
        fullName: c.fullName,
        phone: c.phone,
        passportNo: c.passportNo,
        nationalId: c.nationalId,
        dob: c.dob,
        district: c.district,
        profession: c.profession,
        preferredCountry: c.country,
        source: c.source,
        officeId: office.id,
        createdById: admin?.id,
        assignedToId: c.assignedToId,
        assignedAccountantId: accountant?.id,
        status: RecordStatus.ACTIVE,
      },
    });
    createdCandidates[c.candidateNo] = candidate;

    const file = await db.processingFile.create({
      data: {
        fileNo: c.fileNo,
        candidateId: candidate.id,
        country: c.country,
        currentStage: c.stage,
        status: RecordStatus.ACTIVE,
        company: c.company,
        profession: c.profession,
        agent: c.agentName || null,
        officeId: office.id,
        assignedToId: c.assignedToId,
        contractPackage: c.packageCost,
        packageTitle: `${c.country} - ${c.profession} Work Visa`,
      },
    });
    createdFiles[c.fileNo] = file;

    // Create Passport Process Record
    const issueDate = new Date("2022-01-15");
    const expiryDate = new Date("2032-01-14");
    await db.passportProcess.create({
      data: {
        fileId: file.id,
        passportNumber: c.passportNo,
        issueDate,
        expiryDate,
        issuingAuthority: "DIP/DHAKA",
        verificationStatus: "Verified",
        nationality: "Bangladeshi",
      },
    });

    // Create Medical Record if present
    if (c.medicalResult) {
      await db.medicalProcess.create({
        data: {
          fileId: file.id,
          center: "Ibn Sina GCC GAMCA Medical Center, Dhaka",
          testDate: new Date("2026-02-10"),
          reportDate: new Date("2026-02-12"),
          expiryDate: new Date("2026-04-10"),
          result: c.medicalResult,
        },
      });
    }

    // Create MOFA Record if present
    if (c.mofaNumber) {
      await db.mofaProcess.create({
        data: {
          fileId: file.id,
          mofaNumber: c.mofaNumber,
          submitDate: new Date("2026-02-18"),
          doneDate: new Date("2026-02-22"),
          status: "Done",
        },
      });
    }

    // Create Takamul Record if present
    if (c.takamulNumber) {
      await db.takamulProcess.create({
        data: {
          fileId: file.id,
          certificateNumber: c.takamulNumber,
          registrationNumber: `REG-TKM-${c.passportNo}`,
          examDate: new Date("2026-02-25"),
          centerDistrict: "Dhaka",
          status: "Passed",
          reportStatus: "PASSED",
        },
      });
    }

    // Create Police Clearance Record if present
    if (c.policeAppNo) {
      await db.policeClearance.create({
        data: {
          fileId: file.id,
          applicationNumber: c.policeAppNo,
          issueDate: new Date("2026-02-28"),
          expiryDate: new Date("2026-05-28"),
          result: "Clear / Verified",
          status: "Approved",
        },
      });
    }

    // Create Visa Process Record if present
    if (c.visaNumber) {
      await db.visaProcess.create({
        data: {
          fileId: file.id,
          visaNumber: c.visaNumber,
          issueDate: new Date("2026-03-05"),
          expiryDate: new Date("2026-06-05"),
          status: "Visa Done",
        },
      });
    }

    // Create Payment Deposit Record if amount > 0
    if (c.depositAmount > 0) {
      const pNo = `PAY-2026-${String(payIndex++).padStart(3, "0")}`;
      const payment = await db.payment.create({
        data: {
          paymentNo: pNo,
          invoiceNo: `INV-2026-${String(payIndex).padStart(3, "0")}`,
          candidateId: candidate.id,
          fileId: file.id,
          type: "First Payment Deposit",
          amount: c.depositAmount,
          currency: "BDT",
          method: "Cash / Bank Deposit",
          reference: `REC-${pNo}`,
          collectedAt: new Date("2026-02-12"),
          collector: accountant?.name || "Accounts & Cashier",
          status: "PAID",
          note: `Initial recruitment package advance payment for ${c.fullName}`,
        },
      });

      await db.paymentReceipt.create({
        data: {
          paymentId: payment.id,
          receiptNo: `MR-${pNo}`,
          issuedAt: new Date("2026-02-12"),
          issuedBy: accountant?.id || admin?.id || "admin",
        },
      });
    }
  }

  // 5. Create Realistic Passport Handover Records
  console.log("Creating Realistic Passport Handover Records...");

  // Handover 1: Single - Taken for GAMCA Medical (Collected)
  const cand1 = createdCandidates["CAN-260101"];
  const file1 = createdFiles["FILE-KSA-101"];
  const ho1 = await db.passportHandover.create({
    data: {
      handoverNo: "PH-001/26",
      handoverType: HandoverType.SINGLE,
      handoverMode: HandoverMode.TEMPORARY,
      takerName: "Mohammad Rafiq (Gamca Medical Rider)",
      takerPhone: "01719887711",
      takerDesignation: "Authorized Agency Medical Courier",
      takerNid: "19882692011099881",
      takenAt: new Date("2026-02-08T09:30:00Z"),
      expectedReturn: new Date("2026-02-10T17:00:00Z"),
      takenReason: "Required original passport for physical verification at GCC GAMCA Medical Center (Ibn Sina).",
      returnDate: new Date("2026-02-10T16:00:00Z"),
      status: HandoverStatus.COLLECTED,
      remarks: "Passport returned in good condition after medical slip issue.",
      createdById: tariq?.id,
      officeId: office.id,
    },
  });
  await db.passportHandoverItem.create({
    data: {
      handoverId: ho1.id,
      candidateId: cand1.id,
      fileId: file1.id,
      passportNumber: cand1.passportNo!,
      candidateName: cand1.fullName,
      expectedReturn: new Date("2026-02-10T17:00:00Z"),
      takenReason: "GCC GAMCA Medical checkup",
    },
  });

  // Handover 2: Group - 2 Passports taken for Tasheer / VFS Biometrics (Pending return)
  const cand2 = createdCandidates["CAN-260102"];
  const file2 = createdFiles["FILE-KSA-102"];
  const cand5 = createdCandidates["CAN-260105"];
  const file5 = createdFiles["FILE-KSA-105"];
  const ho2 = await db.passportHandover.create({
    data: {
      handoverNo: "PH-002/26",
      handoverType: HandoverType.GROUP,
      handoverMode: HandoverMode.TEMPORARY,
      takerName: "Delwar Hossain (Agency Field Executive)",
      takerPhone: "01819223344",
      takerDesignation: "Operations Executive, Eastern Overseas",
      takerNid: "19901912015099882",
      takenAt: new Date("2026-03-01T10:00:00Z"),
      expectedReturn: new Date("2026-03-03T18:00:00Z"),
      takenReason: "Submitting passports to Tasheer VFS Global GCC Center for biometric enrollment.",
      status: HandoverStatus.HANDED_OVER,
      remarks: "Candidate appointment scheduled for 11:30 AM at Jamuna Future Park VFS center.",
      createdById: tariq?.id,
      officeId: office.id,
    },
  });
  await db.passportHandoverItem.createMany({
    data: [
      {
        handoverId: ho2.id,
        candidateId: cand2.id,
        fileId: file2.id,
        passportNumber: cand2.passportNo!,
        candidateName: cand2.fullName,
        expectedReturn: new Date("2026-03-03T18:00:00Z"),
        takenReason: "Tasheer VFS Biometric Enrollment",
      },
      {
        handoverId: ho2.id,
        candidateId: cand5.id,
        fileId: file5.id,
        passportNumber: cand5.passportNo!,
        candidateName: cand5.fullName,
        expectedReturn: new Date("2026-03-03T18:00:00Z"),
        takenReason: "Tasheer VFS Biometric Enrollment",
      },
    ],
  });

  // Handover 3: Single (Sadia's desk) - Taken for Police Clearance Verification (Collected)
  const cand6 = createdCandidates["CAN-260106"];
  const file6 = createdFiles["FILE-KSA-106"];
  const ho3 = await db.passportHandover.create({
    data: {
      handoverNo: "PH-003/26",
      handoverType: HandoverType.SINGLE,
      handoverMode: HandoverMode.TEMPORARY,
      takerName: "Md. Al-Amin Mia (Candidate Himself)",
      takerPhone: cand6.phone,
      takerDesignation: "Candidate",
      takerNid: cand6.nationalId,
      takenAt: new Date("2026-02-25T11:00:00Z"),
      expectedReturn: new Date("2026-02-28T17:00:00Z"),
      takenReason: "Physical presence required at Tangail Sadar Thana for Police Clearance verification.",
      returnDate: new Date("2026-02-28T15:30:00Z"),
      status: HandoverStatus.COLLECTED,
      remarks: "PCC verified by Special Branch officer and passport returned to office.",
      createdById: sadia?.id,
      officeId: office.id,
    },
  });
  await db.passportHandoverItem.create({
    data: {
      handoverId: ho3.id,
      candidateId: cand6.id,
      fileId: file6.id,
      passportNumber: cand6.passportNo!,
      candidateName: cand6.fullName,
      expectedReturn: new Date("2026-02-28T17:00:00Z"),
      takenReason: "Thana Police Verification",
    },
  });

  console.log("==================================================");
  console.log("SUCCESSFULLY COMPLETED SEEDING REAL PRODUCTION DATA");
  console.log("==================================================");
}

seedProductionData()
  .catch((e) => {
    console.error("Seeding error:", e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
