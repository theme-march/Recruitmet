/** The candidate Excel layout, shared by "Export Excel" and the ZIP download. */
export const CANDIDATE_EXPORT_WIDTHS = [5, 16, 14, 24, 15, 20, 26, 12, 9, 12, 14, 13, 13, 24, 22, 18, 18, 14, 28, 14, 34, 14, 34, 18, 18, 16, 22, 14, 15, 14, 18, 22, 16, 22, 16, 16, 12, 12, 20, 12, 12, 14, 12, 18, 14, 14, 12, 12, 18, 16, 20, 14, 12, 14, 14, 12, 12];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function candidateExportRows(rows: any[]) {
  const dash = (value: unknown) => {
    const text = String(value ?? "").trim();
    return text === "—" ? "" : text;
  };
  const day = (value?: string | null) => (value ? new Date(value).toISOString().slice(0, 10) : "");

  return rows.map((c, index) => {
    const file = c.activeFile;
    const stages = file?.stageDetails ?? {};
    const interview = c.latestInterview;
    return {
      SL: index + 1,
      "Candidate ID": c.candidateNo,
      "Registration No": dash(c.registrationNo),
      "Full Name": c.fullName,
      Phone: c.phone,
      "Additional Phones": (c.additionalPhones ?? []).join(", "),
      Email: dash(c.email),
      "Date of Birth": dash(c.dob),
      Gender: dash(c.gender),
      "Marital Status": dash(c.maritalStatus),
      "Passport No": dash(c.passportNo),
      "Passport Issue Date": dash(stages["Passport Entry"]?.issueDate),
      "Passport Expiry Date": dash(stages["Passport Entry"]?.expiryDate),
      "Passport Delivery Status": c.passportDelivery?.status ?? "",
      "Passport Taken By": c.passportDelivery?.takenBy ?? "",
      "Passport Taken On": c.passportDelivery?.takenOn ?? "",
      "National ID": dash(c.nationalId),
      District: dash(c.district),
      Address: dash(c.address),
      Education: dash(c.education),
      "Education Details": c.educationDetails ?? "",
      Experience: dash(c.experience),
      "Experience Details": c.experienceDetails ?? "",
      "Trade / Profession": c.profession,
      "Work Category": dash(c.interviewOptions?.workCategory),
      "Target Country": c.preferredCountry,
      "Agent Name": c.agent,
      "Agent Code / ID": c.agentCode || (c.agent === "Direct Office" ? "Direct" : ""),
      "Agent Phone": c.agentPhone ?? "",
      Source: dash(c.source),
      "Registered By": c.registeredBy ?? "",
      "Processing Officer": c.officerName,
      Office: c.officeName ?? "",
      "Interview Drive": interview?.title ?? "",
      "Interview Status": interview?.status ?? "",
      "File No": file?.fileNo ?? "",
      "Pipeline Stage": file?.currentStage ?? "",
      "File Status": file?.status ?? "",
      Company: file?.company ?? "",
      "Medical Result": dash(file?.medicalResult),
      "Medical Expiry": dash(stages["Medical"]?.expiryDate),
      "MOFA Number": dash(stages["MOFA"]?.mofaNumber),
      "MOFA Status": file ? dash(stages["MOFA"]?.status) : "",
      "Takamul Certificate": dash(stages["Takamul"]?.certNo),
      "Police Clearance": file ? dash(stages["Police Clearance"]?.status) : "",
      "Visa Number": dash(stages["Visa Stamping"]?.visaNumber),
      "Visa Status": dash(file?.visaResult),
      "Visa Expiry": dash(stages["Visa Stamping"]?.expiryDate),
      "Manpower Smart Card": dash(stages["Manpower"]?.smartCardNo),
      "Flight Ticket": dash(stages["Flight"]?.ticketNo),
      "Package Title": dash(c.packageTitle),
      "Package Cost (BDT)": c.packageCost || 0,
      "Discount (BDT)": c.discount || 0,
      "Total Paid (BDT)": c.totalPaid || 0,
      "Balance Due (BDT)": c.dueAmount ?? Math.max(0, (c.packageCost || 0) - (c.totalPaid || 0)),
      Status: c.status,
      "Registered On": day(c.createdAt),
    };
  });
}
