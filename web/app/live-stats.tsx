"use client";
import { useEffect, useState } from "react";

type Activity = { counts: { paid: number; rejected: number; claimed: number } };
type Campaign = { budgetRemaining: string; rewardCeiling: string; rewardNgn: number | null };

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

  const left = c ? Math.floor(Number(c.budgetRemaining) / Number(c.rewardCeiling)) : null;
  const dash = down ? "—" : "…";
  return (
    <div className="stats">
      <div className="stat yl"><b>{a ? a.counts.paid : dash}</b><span>real people paid</span></div>
      <div className="stat bk"><b>{a ? a.counts.rejected : dash}</b><span>farmers &amp; repeats rejected</span></div>
      <div className="stat"><b>{c?.rewardNgn ? `₦${c.rewardNgn.toLocaleString()}` : dash}</b><span>cashback per person</span></div>
      <div className="stat"><b>{left ?? dash}</b><span>rewards left in budget</span></div>
    </div>
  );
}
