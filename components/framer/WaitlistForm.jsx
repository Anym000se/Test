// Waitlisted — Framer Code Component
// Drop this file into your Framer project as a Code Component.
// Set your publicKey and apiBase in the property controls.

import { useState, useEffect, useRef } from "react"
import { addPropertyControls, ControlType } from "framer"

const API_BASE_DEFAULT = "https://your-waitlisted-server.com"

export default function WaitlistForm({ publicKey, apiBase, accentColor, borderRadius }) {
  const [step, setStep] = useState("form")
  const [email, setEmail] = useState("")
  const [name, setName] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const [state, setState] = useState(null)
  const [displayPos, setDisplayPos] = useState(null)
  const animFrameRef = useRef(null)

  const api = apiBase || API_BASE_DEFAULT

  useEffect(() => {
    const stored = localStorage.getItem(`wl_${publicKey}`)
    if (stored) {
      try {
        const s = JSON.parse(stored)
        if (s.referralCode) {
          setState(s)
          setDisplayPos(s.position)
          setStep("position")
          refreshPosition(s.referralCode)
        }
      } catch (_) {}
    }
  }, [publicKey])

  async function refreshPosition(refCode) {
    try {
      const res = await fetch(`${api}/api/waitlist/${publicKey}/position/${refCode}`)
      const data = await res.json()
      if (!data.error) {
        setState(prev => ({ ...prev, ...data }))
        animateTo(data.position)
      }
    } catch (_) {}
  }

  function animateTo(target) {
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)
    const start = performance.now()
    const from = displayPos || target
    const duration = 900
    function step(now) {
      const p = Math.min((now - start) / duration, 1)
      const ease = 1 - Math.pow(1 - p, 3)
      setDisplayPos(Math.round(from + (target - from) * ease))
      if (p < 1) animFrameRef.current = requestAnimationFrame(step)
    }
    animFrameRef.current = requestAnimationFrame(step)
  }

  const urlRef = typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("ref")
    : null

  async function handleSignup(e) {
    e.preventDefault()
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Please enter a valid email.")
      return
    }
    setError("")
    setLoading(true)
    try {
      const res = await fetch(`${api}/api/waitlist/${publicKey}/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, name: name || null, referred_by: urlRef }),
      })
      const data = await res.json()
      if (data.error) { setError(data.error); return }
      const s = {
        email: data.email,
        name: data.name,
        referralCode: data.referral_code,
        position: data.position,
        points: data.points,
        tasks: data.tasks || [],
      }
      setState(s)
      localStorage.setItem(`wl_${publicKey}`, JSON.stringify(s))
      animateTo(data.position)
      setStep("position")
    } catch (_) {
      setError("Something went wrong. Please try again.")
    } finally {
      setLoading(false)
    }
  }

  async function completeTask(taskId, answer) {
    const res = await fetch(`${api}/api/waitlist/${publicKey}/tasks/${taskId}/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ referral_code: state.referralCode, answer }),
    })
    const data = await res.json()
    if (!data.error) {
      const updated = {
        ...state,
        position: data.new_position,
        points: data.total_points,
        tasks: state.tasks.map(t => t.id === taskId ? { ...t, completed: true } : t),
      }
      setState(updated)
      localStorage.setItem(`wl_${publicKey}`, JSON.stringify(updated))
      animateTo(data.new_position)
    }
  }

  const refUrl = typeof window !== "undefined" && state
    ? `${window.location.origin}${window.location.pathname}?ref=${state.referralCode}`
    : ""

  const accent = accentColor || "#6366f1"
  const br = borderRadius || 12

  const baseStyles = {
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    width: "100%",
    maxWidth: 480,
    boxSizing: "border-box",
  }

  if (step === "form") {
    return (
      <div style={baseStyles}>
        <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: br, padding: "28px 24px", boxShadow: "0 1px 3px rgba(0,0,0,.06)" }}>
          <p style={{ fontWeight: 700, fontSize: "1.1rem", color: "#111827", margin: "0 0 6px" }}>Join the Waitlist</p>
          <p style={{ fontSize: ".85rem", color: "#6b7280", margin: "0 0 18px" }}>Be first to know when we launch.</p>
          <form onSubmit={handleSignup} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <input
              type="text" placeholder="Your name (optional)" value={name}
              onChange={e => setName(e.target.value)}
              style={{ padding: "10px 14px", border: "1px solid #d1d5db", borderRadius: 8, fontSize: ".9rem", outline: "none" }}
            />
            <input
              type="email" placeholder="your@email.com" value={email} required
              onChange={e => setEmail(e.target.value)}
              style={{ padding: "10px 14px", border: "1px solid #d1d5db", borderRadius: 8, fontSize: ".9rem", outline: "none" }}
            />
            {error && <p style={{ color: "#ef4444", fontSize: ".8rem", margin: 0 }}>{error}</p>}
            <button
              type="submit" disabled={loading}
              style={{ padding: "11px", background: loading ? "#a5b4fc" : accent, color: "#fff", border: "none", borderRadius: 8, fontSize: ".9rem", fontWeight: 600, cursor: loading ? "not-allowed" : "pointer" }}
            >
              {loading ? "Joining..." : "Get Early Access"}
            </button>
          </form>
        </div>
      </div>
    )
  }

  return (
    <div style={baseStyles}>
      <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: br, padding: "28px 24px", boxShadow: "0 1px 3px rgba(0,0,0,.06)" }}>
        <div style={{ textAlign: "center", paddingBottom: 16 }}>
          <p style={{ fontSize: ".78rem", color: "#9ca3af", textTransform: "uppercase", letterSpacing: ".05em", margin: "0 0 4px" }}>Your position</p>
          <p style={{ fontSize: "3.5rem", fontWeight: 800, color: accent, lineHeight: 1, margin: 0 }}>#{(displayPos || 0).toLocaleString()}</p>
          <p style={{ fontSize: ".82rem", color: "#9ca3af", marginTop: 4 }}>on the waitlist</p>
        </div>

        <div style={{ background: "#f5f3ff", borderRadius: 8, padding: 14, marginTop: 8 }}>
          <p style={{ fontSize: ".75rem", color: "#7c3aed", fontWeight: 600, textTransform: "uppercase", letterSpacing: ".05em", margin: "0 0 8px" }}>Refer friends → move up faster</p>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              type="text" readOnly value={refUrl}
              style={{ flex: 1, padding: "8px 10px", border: "1px solid #ddd6fe", borderRadius: 6, fontSize: ".8rem", background: "#fff", color: "#374151", outline: "none" }}
            />
            <button
              onClick={() => navigator.clipboard.writeText(refUrl)}
              style={{ padding: "8px 14px", background: "#7c3aed", color: "#fff", border: "none", borderRadius: 6, fontSize: ".8rem", fontWeight: 600, cursor: "pointer" }}
            >Copy</button>
          </div>
        </div>

        {state?.tasks?.length > 0 && (
          <div style={{ marginTop: 18 }}>
            <p style={{ fontSize: ".78rem", color: "#6b7280", fontWeight: 600, textTransform: "uppercase", letterSpacing: ".05em", marginBottom: 10 }}>Complete quests to move up faster</p>
            {state.tasks.map(task => (
              <div key={task.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px", border: `1px solid ${task.completed ? "#bbf7d0" : "#e5e7eb"}`, borderRadius: 8, marginBottom: 8, background: task.completed ? "#f0fdf4" : "#fafafa" }}>
                <div>
                  <p style={{ fontWeight: 500, fontSize: ".85rem", color: "#374151", margin: "0 0 2px" }}>{task.label}</p>
                  <p style={{ fontSize: ".75rem", color: "#9ca3af", margin: 0 }}>+{task.points} pts</p>
                </div>
                {task.completed
                  ? <span style={{ fontSize: ".78rem", color: "#16a34a", fontWeight: 600 }}>Done ✓</span>
                  : <button
                      onClick={() => { if (task.config?.url) window.open(task.config.url, "_blank"); completeTask(task.id) }}
                      style={{ padding: "6px 12px", background: accent, color: "#fff", border: "none", borderRadius: 6, fontSize: ".78rem", fontWeight: 600, cursor: "pointer" }}
                    >Start</button>
                }
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

addPropertyControls(WaitlistForm, {
  publicKey: {
    type: ControlType.String,
    title: "Public Key",
    defaultValue: "pk_...",
  },
  apiBase: {
    type: ControlType.String,
    title: "API Base URL",
    defaultValue: API_BASE_DEFAULT,
  },
  accentColor: {
    type: ControlType.Color,
    title: "Accent Color",
    defaultValue: "#6366f1",
  },
  borderRadius: {
    type: ControlType.Number,
    title: "Border Radius",
    defaultValue: 12,
    min: 0,
    max: 32,
    step: 1,
  },
})
