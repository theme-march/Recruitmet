export type CollectorInfo = {
  name: string;
  role: "Super Administrator" | "Processing Officer" | "Accounts & Cashier" | "Front Desk & Call Center";
  email: string;
  office: string;
};

export function getCollectorDetails(rawCollector?: string | null): CollectorInfo {
  if (!rawCollector || !rawCollector.trim()) {
    return {
      name: "Accounts & Cashier Desk",
      role: "Accounts & Cashier",
      email: "accountant@orbit.com",
      office: "Dhaka Head Office",
    };
  }

  const trimmed = rawCollector.trim();
  const lower = trimmed.toLowerCase();

  if (lower.includes("sadia")) {
    return {
      name: "Sadia Islam",
      role: "Processing Officer",
      email: "sadia@orbit.com",
      office: "Dhaka Head Office",
    };
  }

  if (lower.includes("tariq")) {
    return {
      name: "Tariq Hasan (Processing Manager 2)",
      role: "Processing Officer",
      email: "tariq@orbit.com",
      office: "Dhaka Head Office",
    };
  }

  if (lower.includes("tanvir")) {
    return {
      name: "Tanvir Ahmed (Accountant 1)",
      role: "Accounts & Cashier",
      email: "accountant@orbit.com",
      office: "Dhaka Head Office",
    };
  }

  if (lower.includes("kamal")) {
    return {
      name: "Kamal Hossain (Accountant 2)",
      role: "Accounts & Cashier",
      email: "kamal@orbit.com",
      office: "Dhaka Head Office",
    };
  }

  if (lower.includes("ahmed") || lower.includes("rahman") || lower.includes("admin")) {
    return {
      name: "Ahmed Rahman",
      role: "Super Administrator",
      email: "admin@orbit.com",
      office: "Dhaka Head Office",
    };
  }

  if (lower.includes("fatima")) {
    return {
      name: "Fatima Begum (Front Desk)",
      role: "Front Desk & Call Center",
      email: "frontdesk@orbit.com",
      office: "Dhaka Head Office",
    };
  }

  const role: CollectorInfo["role"] =
    lower.includes("account") || lower.includes("cashier")
      ? "Accounts & Cashier"
      : lower.includes("processing") || lower.includes("officer") || lower.includes("manager")
      ? "Processing Officer"
      : "Super Administrator";

  const email =
    role === "Accounts & Cashier"
      ? "accountant@orbit.com"
      : role === "Processing Officer"
      ? "processing@orbit.com"
      : "admin@orbit.com";

  return {
    name: trimmed,
    role,
    email,
    office: "Dhaka Head Office",
  };
}
