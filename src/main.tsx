import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { api, voteToken } from "./api";
import { Bear, Balloons, Pacifier, Shark } from "./Art";
import { Admin } from "./Admin";
import { Confetti } from "./Confetti";
import "./style.css";

type State = {
  state: "unscheduled" | "scheduled" | "waiting" | "revealed";
  scheduledAt: string | null;
  serverNow: string;
  total: number;
  result?: "girl" | "boy";
};
const formatDate = (value: string) =>
  new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    dateStyle: "long",
    timeStyle: "short",
    hourCycle: "h23",
  }).format(new Date(value));
function PublicPage() {
  const [state, setState] = useState<State | null>(null);
  const [offset, setOffset] = useState(0);
  const [clock, setClock] = useState(Date.now());
  const [error, setError] = useState("");
  const [choice, setChoice] = useState<"girl" | "boy" | "">("");
  const [anonymous, setAnonymous] = useState(false);
  const [name, setName] = useState("");
  const [comment, setComment] = useState("");
  const [saved, setSaved] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState("");
  const [voteReady, setVoteReady] = useState(false);
  async function refresh() {
    try {
      const data = await api<State>("/state");
      setState(data);
      setOffset(new Date(data.serverNow).getTime() - Date.now());
      setError("");
    } catch {
      setError(
        "No pudimos actualizar la información. Estamos intentando reconectar.",
      );
    }
  }
  useEffect(() => {
    void refresh();
    try {
      const t = voteToken();
      setToken(t);
      fetch("/api/vote", { headers: { "x-vote-token": t } })
        .then(async (r) => {
          if (!r.ok) throw new Error();
          const { vote } = await r.json();
          if (vote) {
            setChoice(vote.choice);
            setAnonymous(vote.anonymous);
            setName(vote.name ?? "");
            setComment(vote.comment ?? "");
            setSaved(true);
          }
          setVoteReady(true);
        })
        .catch(() =>
          setError(
            "No pudimos recuperar tu predicción. Recargá la página para volver a intentar.",
          ),
        );
    } catch {
      setError(
        "Habilitá el almacenamiento de este navegador para guardar y corregir tu voto.",
      );
    }
    const events = new EventSource("/api/events");
    events.addEventListener("change", () => {
      void refresh();
    });
    events.onopen = () => {
      void refresh();
    };
    // Poll regardless of SSE status: covers proxies that silently drop an open stream.
    const poll = setInterval(() => {
      void refresh();
    }, 10000);
    const tick = setInterval(() => setClock(Date.now()), 1000);
    const focus = () => {
      void refresh();
    };
    window.addEventListener("focus", focus);
    return () => {
      events.close();
      clearInterval(poll);
      clearInterval(tick);
      window.removeEventListener("focus", focus);
    };
  }, []);
  const remaining = state?.scheduledAt
    ? Math.max(0, new Date(state.scheduledAt).getTime() - (clock + offset))
    : 0;
  useEffect(() => {
    if (state?.state === "scheduled" && remaining === 0) void refresh();
  }, [state?.state, remaining === 0]);
  const waiting =
    state?.state === "waiting" ||
    (state?.state === "scheduled" && remaining === 0);
  const revealed = state?.state === "revealed";
  const revealRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!revealed) return;
    revealRef.current?.focus({ preventScroll: true });
    revealRef.current?.scrollIntoView({ behavior: 'instant', block: 'center' });
  }, [revealed]);
  const open = state && !waiting && !revealed;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/votes", {
        token,
        choice,
        anonymous,
        name: anonymous ? undefined : name,
        comment,
      });
      setSaved(true);
      setEditing(false);
      void refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <header className="site-header">
        <span className="header-note">DANIELA & LUCIANO</span>
      </header>
      <main>
        <section className={`hero ${revealed ? `reveal ${state.result}` : ""}`}>
          <div className="hero-art balloon-left">
            <Balloons pink />
          </div>
          <div className="hero-art balloon-right">
            <Balloons />
          </div>
          <span className="spark spark-one">✧</span>
          <span className="spark spark-two">✦</span>
          <span className="little-heart">♡</span>
          <div className="eyebrow">
            <span /> UNA PEQUEÑA SORPRESA, UN AMOR ENORME <span />
          </div>
          <p className="hero-intro">El bebé de</p>
          <h1>
            Daniela <span>&</span> Luciano
          </h1>
          {revealed ? (
            <>
              <div className="reveal-result" role="status" ref={revealRef} tabIndex={-1}>
                <p className="reveal-label">
                  ¡La espera más linda llegó a su fin!
                </p>
                <h2 className="reveal-title">
                  ¡Es {state.result === "girl" ? "una niña" : "un niño"}!
                </h2>
                <p>Gracias por compartir este momento con nosotros.</p>
              </div>
              {state.result && <Confetti result={state.result} />}
            </>
          ) : (
            <>
              <h2 className="question">
                ¿Niña <span>o</span> niño?
              </h2>
              <p className="hero-description">
                Una nueva personita viene en camino.
                <br />Y vos sos parte de esta historia.
              </p>
              <a
                className="button primary"
                href={waiting ? "#momento" : "#prediccion"}
              >
                {waiting ? "Compartí la espera" : "Hacé tu predicción"}{" "}
                <span>♡</span>
              </a>
              <p className="tiny-note">
                Un poquito de intuición. Muchísimo amor.
              </p>
            </>
          )}
          <div className="hero-art bear">
            <Bear />
          </div>
          <div className="hero-art shark">
            <Shark />
          </div>
          <div className="hero-art pacifier">
            <Pacifier pink />
          </div>
          <div className="hero-bottom">
            <span>HECHO CON AMOR</span>
            <span className="dotted-line" />
            <span>PARA NUESTRA GENTE</span>
          </div>
        </section>
        <section className="moment section-wrap" id="momento">
          <div className="section-kicker">GUARDÁ UN LUGAR PARA LA SORPRESA</div>
          <h2>
            {revealed
              ? "Un día para recordar"
              : waiting
                ? "¡Ya es la hora!"
                : "Cada vez falta menos"}
          </h2>
          {!state ? (
            <p role="status">Estamos preparando la invitación…</p>
          ) : revealed ? (
            <p>El comienzo de una aventura llena de amor. ♡</p>
          ) : waiting ? (
            <div className="waiting-box" role="status">
              <span className="waiting-heart">♡</span>
              <p>
                Estamos esperando a que Daniela y Luciano hagan la revelación.
              </p>
              <small>
                Quedate por acá. La sorpresa va a aparecer automáticamente.
              </small>
            </div>
          ) : state.scheduledAt ? (
            <>
              <p className="event-date">
                {formatDate(state.scheduledAt)} <span>· hora argentina</span>
              </p>
              <div
                className="countdown"
                aria-label="Tiempo hasta la sala de espera"
              >
                {[
                  [Math.floor(remaining / 86400000), "días"],
                  [Math.floor(remaining / 3600000) % 24, "horas"],
                  [Math.floor(remaining / 60000) % 60, "minutos"],
                  [Math.floor(remaining / 1000) % 60, "segundos"],
                ].map(([n, label]) => (
                  <div key={label}>
                    <strong>{String(n).padStart(2, "0")}</strong>
                    <span>{label}</span>
                  </div>
                ))}
              </div>
              <p className="muted">
                Ese día nos encontramos acá para descubrirlo juntos.
              </p>
            </>
          ) : (
            <p>Pronto vamos a anunciar la fecha de la revelación</p>
          )}
        </section>
        {error && (
          <div className="notice error section-wrap" role="alert">
            {error}
          </div>
        )}
        {open && (
          <section className="prediction section-wrap" id="prediccion">
            <div className="form-heading">
              <span className="section-kicker">¿QUÉ TE DICE EL CORAZÓN?</span>
              <h2>Hacé tu predicción</h2>
              <p>No hay respuestas equivocadas. Solo ganas de conocerle.</p>
            </div>
            {saved && !editing ? (
              <div className="saved" role="status">
                <span className="saved-icon">♡</span>
                <h3>¡Tu predicción quedó guardada!</h3>
                <p>
                  Elegiste{" "}
                  <strong>{choice === "girl" ? "Niña" : "Niño"}</strong>.
                  Gracias por ser parte de esta espera tan linda.
                </p>
                <button
                  className="button secondary"
                  onClick={() => setEditing(true)}
                >
                  Corregir mi predicción
                </button>
                <small>
                  Podés volver y corregirla desde este navegador hasta el
                  cierre.
                </small>
              </div>
            ) : (
              <form onSubmit={submit}>
                <fieldset disabled={busy || !voteReady}>
                  <legend>
                    Yo creo que va a ser…{" "}
                    <span className="required">(obligatorio)</span>
                  </legend>
                  <div className="choices">
                    {(["girl", "boy"] as const).map((c) => (
                      <label
                        key={c}
                        className={`choice ${c} ${choice === c ? "selected" : ""}`}
                      >
                        <input
                          type="radio"
                          name="choice"
                          value={c}
                          required
                          checked={choice === c}
                          onChange={() => setChoice(c)}
                        />
                        <span className="radio-mark" />
                        <div className="choice-art">
                          <Pacifier pink={c === "girl"} />
                        </div>
                        <strong>{c === "girl" ? "Niña" : "Niño"}</strong>
                        <span>
                          {c === "girl"
                            ? "¡Tengo una corazonada!"
                            : "¡Mi intuición me lo dice!"}
                        </span>
                      </label>
                    ))}
                  </div>
                  <label className="check-label">
                    <input
                      type="checkbox"
                      checked={anonymous}
                      onChange={(e) => {
                        setAnonymous(e.target.checked);
                        if (e.target.checked) setName("");
                      }}
                    />{" "}
                    Votar de forma anónima
                  </label>
                  {!anonymous && (
                    <label className="field">
                      Nombre y apellido{" "}
                      <input
                        autoComplete="name"
                        required
                        maxLength={100}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Así sabemos quién se suma a la ilusión"
                      />
                    </label>
                  )}
                  <label className="field">
                    ¿Qué mensaje le querés dejar al bebé?{" "}
                    <span className="optional">(opcional)</span>
                    <textarea
                      maxLength={1000}
                      rows={3}
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Un deseo, unas palabras, mucho amor…"
                    />
                    <span className="char-count">{comment.length}/1000</span>
                  </label>
                  <button
                    className="button primary submit"
                    disabled={busy || !choice || !voteReady}
                  >
                    {busy
                      ? "Guardando…"
                      : saved
                        ? "Guardar mi corrección"
                        : "Guardar mi predicción"}{" "}
                    <span>♡</span>
                  </button>
                  {editing && (
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => setEditing(false)}
                    >
                      Volver a mi confirmación
                    </button>
                  )}
                  <p className="privacy-note">
                    Tu nombre y tu mensaje solo los van a ver Daniela y Luciano.
                  </p>
                </fieldset>
              </form>
            )}
          </section>
        )}
        {waiting && saved && (
          <div className="section-wrap closed-vote">
            <strong>¡Tu predicción quedó guardada!</strong>
            <p>La votación cerró. Ahora, a compartir la emoción.</p>
          </div>
        )}
        {state && (
          <section className="community section-wrap">
            <div className="community-art">
              <Shark pink />
            </div>
            <div>
              <strong>{state.total}</strong>
              <h2>
                {state.total === 1 ? "Corazón se sumó" : "Corazones se sumaron"}
              </h2>
              <p>Cada predicción es una forma de decir: ya te queremos.</p>
            </div>
            <div className="community-art">
              <Shark />
            </div>
          </section>
        )}
        <section className="closing section-wrap">
          <span>♡</span>
          <h2>
            Sea cual sea la sorpresa,
            <br />
            el amor ya es enorme.
          </h2>
          <p>Gracias por acompañarnos en la aventura más linda.</p>
          <p className="signature">Daniela y Luciano</p>
        </section>
      </main>
      <footer>
        <span>Hecho con mucho amor y un poquito de impaciencia.</span>
        <a href="/admin">Acceso para los papás</a>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {window.location.pathname.startsWith("/admin") ? <Admin /> : <PublicPage />}
  </React.StrictMode>,
);
