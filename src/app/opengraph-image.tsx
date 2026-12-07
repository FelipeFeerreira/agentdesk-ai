import { ImageResponse } from "next/og";

export const alt = "AgentDesk AI — AI Customer Support & Sales Automation";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Same tokens as the app (globals.css): flat surfaces, 1px rules, one blue accent.
const INK_900 = "#111827";
const INK_500 = "#5b6472";
const INK_200 = "#e1e4e9";
const INK_50 = "#f7f8fa";
const BRAND_600 = "#1e5593";

// The ImageResponse renderer cannot read the app's woff2 web fonts, so this uses
// its bundled neutral sans instead of IBM Plex (no font file added to the repo).
export default function OpenGraphImage() {
  const facts = ["Typed tools, real order data", "Refund limit in code", "Human approval, audit trail"];
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: INK_50,
          borderTop: `8px solid ${BRAND_600}`,
          padding: "64px 80px",
          color: INK_900,
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 4,
              background: INK_900,
              color: "white",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 22,
              letterSpacing: 1,
            }}
          >
            AD
          </div>
          <div style={{ fontSize: 30, fontWeight: 600 }}>AgentDesk AI</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 60, fontWeight: 600, lineHeight: 1.15, maxWidth: 960 }}>
            AI agents that actually work with your business
          </div>
          <div style={{ marginTop: 22, fontSize: 28, lineHeight: 1.4, color: INK_500, maxWidth: 940 }}>
            Customer support, lead qualification and automation connected to real data, tools and workflows.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            border: `1px solid ${INK_200}`,
            borderRadius: 4,
            background: "white",
          }}
        >
          {facts.map((f, i) => (
            <div
              key={f}
              style={{
                flex: 1,
                display: "flex",
                padding: "18px 22px",
                fontSize: 22,
                color: INK_900,
                borderLeft: i === 0 ? "none" : `1px solid ${INK_200}`,
              }}
            >
              {f}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size },
  );
}
