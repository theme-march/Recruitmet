import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { toAppRole } from "@/lib/roles";
import { MyProfilePage } from "@/components/modules/my-profile-page";

export const metadata = { title: "My Profile | Orbit Overseas" };

export default async function Page() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (toAppRole(session.user.role.name) === "AGENT") redirect("/dashboard");
  return <MyProfilePage />;
}
