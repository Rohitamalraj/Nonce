"use client";
import { useEffect, useState } from "react";

type Activity = { counts: { paid: number; rejected: number; claimed: number; purchases?: number; humans?: number } };
type Campaign = { budgetRemaining: string; purchases?: string };

export default function LiveStats() {
  const [a, setA] = useState<Activity | null>(null);
  const [c, setC] = useState<Campaign | null>(null);
  const [down, setDown] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [ra, rc] = await Promise.all([fetch("/api/activity"), fetch("/api/campaign")]);
        if (!ra.ok || !rc.ok) throw new Error();
        const [ja, jc] = await Promise.all([ra.json(), rc.json()]);
        if (alive) { setA(ja); setC(jc); setDown(false); }
      } catch { if (alive) setDown(true); }
    };
    load();
    const t = setInterval(load, 8000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  const dash = down ? "—" : "…";
  return (
    <div className="stats">
      <div className="stat yl"><b>{a ? a.counts.humans ?? 0 : dash}</b><span>verified people served</span></div>
      <div className="stat"><b>{a ? a.counts.purchases ?? 0 : dash}</b><span>paid queries counted</span></div>
      <div className="stat"><b>{a ? a.counts.paid : dash}</b><span>rewards paid</span></div>
      <div className="stat bk"><b>{a ? a.counts.rejected : dash}</b><span>farming attempts refused</span></div>
    </div>
  );
}
