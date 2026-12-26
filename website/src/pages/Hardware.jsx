import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHero, Reveal, Icon, CtaBand } from '../components/ui.jsx'
import { PRINTERS, CAMERAS } from '../data/content.js'
import { sendLead } from '../lib/api.js'

const IN_THE_BOX = [
  ['Booth unit', 'Compact retro body, touchscreen, studio ring light — carried by one person'],
  ['Camera', 'Canon mirrorless (EOS R-series class) with tether-ready mount'],
  ['Printer', 'DNP dye-sub inside — warm, dry prints in ~12 seconds'],
  ['Lighting', 'Adjustable pro LED lighting tuned for skin tones, any venue'],
  ['Print kit', 'Custom print templates, themed frames and your first media pack'],
  ['Software', 'HappyPix pre-wired: gallery, guest QR downloads and payments'],
  ['Travel case', 'Everything packs into one rolling case — car boot to ballroom in minutes'],
]

export default function Hardware() {
  const [form, setForm] = useState({ name: '', email: '', message: '' })
  const [sent, setSent] = useState(false)

  const notify = async (e) => {
    e.preventDefault()
    try {
      await sendLead({ ...form, type: 'hardware', message: `Booth hardware interest. ${form.message}` })
    } catch { /* demo: acknowledge anyway */ }
    setSent(true)
  }

  return (
    <>
      <PageHero
        kicker="Hardware & compatibility"
        title={<>Your gear. Our <span className="accent-it">good manners.</span></>}
        sub="HappyPix is software-first: it speaks politely to the professional printers and cameras the industry already trusts. And because everyone asks — yes, our own booth is on its way."
      />

      <section className="section">
        <div className="wrap">
          <div className="grid-2">
            <Reveal>
              <div className="photo-card" style={{ height: 420 }}><img src="/images/retro-booth.jpg" alt="The upcoming HappyPix booth" loading="lazy" /></div>
            </Reveal>
            <Reveal delay={0.1}>
              <div>
                <span className="chip chip-soon">Booth hardware — coming soon</span>
                <h2 className="h-md" style={{ margin: '18px 0 14px' }}>The HappyPix Booth</h2>
                <p className="lead" style={{ fontSize: 16.5 }}>
                  A compact, portable booth with a big touchscreen, studio ring light, Canon heart and a DNP soul —
                  designed to be carried by one person and admired by everyone else. Rental-ready shell, permanent-install manners.
                </p>
                {sent ? (
                  <div className="form-ok" style={{ marginTop: 22 }}>Lovely — you're on the booth list. We'll write the moment pre-orders open.</div>
                ) : (
                  <form onSubmit={notify} style={{ display: 'grid', gap: 12, marginTop: 22 }}>
                    <div className="form-grid">
                      <div className="field"><label htmlFor="hw-name">Name</label><input id="hw-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Your name" /></div>
                      <div className="field"><label htmlFor="hw-email">Email</label><input id="hw-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@studio.com" /></div>
                    </div>
                    <button className="btn btn-ink" type="submit" style={{ justifySelf: 'start' }}>Notify me at launch</button>
                  </form>
                )}
              </div>
            </Reveal>
          </div>

          <Reveal className="section-head" style={{ marginTop: 64, marginBottom: 26 }}>
            <span className="kicker c-pink">In the box</span>
            <h2 className="h-md">What ships with the booth</h2>
          </Reveal>
          <Reveal>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead><tr><th style={{ width: '26%' }}>Component</th><th>Details</th></tr></thead>
                <tbody>
                  {IN_THE_BOX.map(([item, detail]) => (
                    <tr key={item}><td><b>{item}</b></td><td>{detail}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="section section-cream" style={{ borderTop: '1px solid var(--line)', borderBottom: '1px solid var(--line)' }}>
        <div className="wrap">
          <Reveal className="section-head">
            <span className="kicker c-pink">Choose your setup</span>
            <h2 className="h-lg">Built for the booth you <span className="accent-it" style={{ color: 'var(--pink)' }}>actually run.</span></h2>
            <p className="lead">Settle in at a studio rig or take the party on the road — HappyPix works your way.</p>
          </Reveal>

          <Reveal>
            <div className="grid-2" style={{ gap: 22, marginTop: 34 }}>
              <article style={{ background: '#fff', border: '1px solid var(--line)', borderRadius: 18, padding: 30, display: 'flex', flexDirection: 'column', boxShadow: '0 14px 40px rgba(28,24,39,.07)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, marginBottom: 22 }}>
                  <div>
                    <span className="chip" style={{ background: 'rgba(95,76,170,.1)', color: '#5F4CAA' }}>Studio / permanent</span>
                    <h3 style={{ fontSize: 27, lineHeight: 1.1, margin: '15px 0 5px' }}>The full kit</h3>
                    <p style={{ margin: 0, color: 'var(--muted)', fontSize: 14 }}>Windows desktop kiosk</p>
                  </div>
                  <div style={{ width: 58, height: 58, flex: '0 0 58px', border: '1px solid rgba(95,76,170,.2)', borderRadius: 14, background: 'rgba(95,76,170,.08)', color: '#5F4CAA', display: 'grid', placeItems: 'center', fontSize: 26 }} aria-hidden="true">▰</div>
                </div>

                <p style={{ fontSize: 15.5, lineHeight: 1.65, margin: '0 0 22px' }}>Made for high-volume weddings, corporate activations and venue installations where every print counts.</p>

                <div className="tbl-wrap" style={{ border: 0, margin: '0 0 22px' }}>
                  <table className="tbl" style={{ fontSize: 13.5 }}>
                    <tbody>
                      <tr><td style={{ width: '28%' }}><b>Camera</b></td><td>Canon or Nikon DSLR / mirrorless over USB with native SDK control.</td></tr>
                      <tr><td><b>Printer</b></td><td>DNP DS620A, RX1HS or QW410 over USB.</td></tr>
                      <tr><td><b>The upside</b></td><td>Fast capture, full studio-light control and heavy-duty print spooling.</td></tr>
                    </tbody>
                  </table>
                </div>

                <div style={{ marginTop: 'auto', borderTop: '1px solid var(--line)', paddingTop: 18, color: '#5F4CAA', fontSize: 13.5 }}>
                  <b>Choose this for</b> physical dye-sub prints and a professional DSLR or studio flash setup.
                </div>
              </article>

              <article style={{ background: '#fff', border: '1px solid var(--line)', borderRadius: 18, padding: 30, display: 'flex', flexDirection: 'column', boxShadow: '0 14px 40px rgba(234,9,127,.07)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, marginBottom: 22 }}>
                  <div>
                    <span className="chip chip-pink">Portable / roaming</span>
                    <h3 style={{ fontSize: 27, lineHeight: 1.1, margin: '15px 0 5px' }}>The light-touch kit</h3>
                    <p style={{ margin: 0, color: 'var(--muted)', fontSize: 14 }}>iPad or Android tablet</p>
                  </div>
                  <div style={{ width: 58, height: 58, flex: '0 0 58px', border: '1px solid rgba(234,9,127,.18)', borderRadius: 14, background: 'rgba(234,9,127,.07)', color: '#EA097F', display: 'grid', placeItems: 'center', fontSize: 26 }} aria-hidden="true">▯</div>
                </div>

                <p style={{ fontSize: 15.5, lineHeight: 1.65, margin: '0 0 22px' }}>Made for roaming attendants, birthdays, pop-ups and compact party corners where setup time matters.</p>

                <div className="tbl-wrap" style={{ border: 0, margin: '0 0 22px' }}>
                  <table className="tbl" style={{ fontSize: 13.5 }}>
                    <tbody>
                      <tr><td style={{ width: '28%' }}><b>Camera</b></td><td>The tablet camera, or a Canon EOS R50, R100 or M50 II over CCAPI Wi-Fi.</td></tr>
                      <tr><td><b>Prints</b></td><td>Guest photos and QR downloads; pair with a compatible mobile print workflow.</td></tr>
                      <tr><td><b>The upside</b></td><td>Wireless, battery-powered and quick to move from room to room.</td></tr>
                    </tbody>
                  </table>
                </div>

                <div style={{ marginTop: 'auto', borderTop: '1px solid var(--line)', paddingTop: 18, color: '#EA097F', fontSize: 13.5 }}>
                  <b>Choose this for</b> maximum portability and a setup with few or no cables.
                </div>
              </article>
            </div>
          </Reveal>

          <Reveal style={{ marginTop: 22 }}>
            <div className="sticky-note" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
              <span>Not sure which direction suits your events? Tell us what you are already carrying.</span>
              <Link to="/contact" className="c-pink" style={{ fontWeight: 800, whiteSpace: 'nowrap' }}>Ask about my setup →</Link>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="section section-cream">
        <div className="wrap">
          <Reveal className="section-head">
            <span className="kicker c-blue">Printers — DNP dye-sub</span>
            <h2 className="h-lg">Warm prints in ~12 seconds, <span className="accent-it" style={{ color: 'var(--blue)' }}>dry on landing</span></h2>
            <p className="lead">HappyPix drives these DNP workhorses over the standard print pipeline, with per-event print caps and copy counts set from the CRM.</p>
          </Reveal>
          <Reveal>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead><tr><th>Printer</th><th>Format</th><th>Status</th><th>Why operators love it</th></tr></thead>
                <tbody>
                  {PRINTERS.map((p) => (
                    <tr key={p.model}>
                      <td><b>{p.brand} {p.model}</b></td><td>{p.kind}</td>
                      <td><span className="pill pill-g">{p.status}</span></td>
                      <td style={{ color: 'var(--muted)' }}>{p.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <Reveal className="section-head">
            <span className="kicker c-purple">Cameras — Canon tethering</span>
            <h2 className="h-lg">A real camera makes a <span className="accent-it" style={{ color: 'var(--purple)' }}>real</span> difference</h2>
            <p className="lead">Phone cameras are the backup dancers. These Canons — over USB tethering and Canon CCAPI — are the headline act: live preview, remote shutter and full-quality frames straight into the strip.</p>
          </Reveal>
          <Reveal>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead><tr><th>Camera</th><th>Connection</th><th>Status</th></tr></thead>
                <tbody>
                  {CAMERAS.map((c) => (
                    <tr key={c.model}>
                      <td><b>{c.brand} {c.model}</b></td><td>{c.kind}</td>
                      <td><span className="pill pill-g">{c.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Reveal>
          <Reveal style={{ marginTop: 24 }}>
            <div className="sticky-note">
              Running something not on the list? If it prints through the standard pipeline or tethers over USB/CCAPI, there's a good
              chance HappyPix already gets along with it — <Link to="/contact" className="c-pink" style={{ fontWeight: 700 }}>ask us about your setup</Link> before you buy anything new.
            </div>
          </Reveal>
        </div>
      </section>

      <CtaBand title="Already own the gear?" sub="Then you're most of the way there. Start the software free and put your printer and camera to work this weekend." cta="Start free — 14 days" to="/pricing" />
    </>
  )
}
