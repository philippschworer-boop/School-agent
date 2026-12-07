import { JoinForm } from "./JoinForm.tsx";

export const dynamic = "force-dynamic";

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <div className="login">
      <p className="eyebrow dark">School</p>
      <h1>Tomorrow's plan, from the class emails</h1>
      <p className="meta">What's happening at school tomorrow and what to pack, with a reminder on your phone. Type your child's first name to start.</p>
      <JoinForm code={code} />
    </div>
  );
}
