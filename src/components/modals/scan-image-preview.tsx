"use client";

import { useState } from "react";

export function ScanImagePreview({ url, title, zoom = 1, rotation = 0 }: {
  url: string; title: string; zoom?: number; rotation?: number;
}) {
  const [origin, setOrigin] = useState<string | null>(null);
  return <div className="passport-modal-preview-card">
    <div className="passport-modal-preview-box"
      onPointerMove={event => {
        if (event.pointerType === "touch") return;
        const bounds = event.currentTarget.getBoundingClientRect();
        const x = (event.clientX - bounds.left) / bounds.width;
        const y = (event.clientY - bounds.top) / bounds.height;
        setOrigin(`${x * 100}% ${y * 100}%`);
      }}
      onPointerLeave={() => setOrigin(null)}
      onPointerCancel={() => setOrigin(null)}>
      <img src={url} alt={title} className="passport-modal-preview-img" style={{
        transform: `rotate(${rotation}deg) scale(${zoom * (origin ? 1.8 : 1)})`,
        transformOrigin: origin || "center",
        transition: origin ? "transform 0.08s ease-out" : "transform 0.2s ease",
      }} />
    </div>
  </div>;
}
