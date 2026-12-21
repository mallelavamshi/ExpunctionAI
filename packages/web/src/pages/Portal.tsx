import { useEffect, useState } from "react";
import { CircleCheck, FlaskConical, LoaderCircle, Lock, Scale } from "lucide-react";
import { call } from "../api.ts";
import { fmtFull } from "../lib.ts";

type Hello = {
  firstName: string;
  firm: { name: string; lawyer: string; phone: string };
  locked: boolean;
  canVerify: boolean;
  /** On the hosted sample site only: a fictional client's details, shown so a visitor can try the page. */
  sample: { lastName: string; dateOfBirth: string } | null;
};

/** 1998-06-30 → 06/30/1998, the way the date box takes it. */
const usDate = (iso: string) => {
  const [y, m, d] = iso.split("-");
  return `${m}/${d}/${y}`;
};
type Details = {
  offer: { remedy: "expunction" | "nondisclosure"; status: "eligible" | "waiting"; eligibleOn: string | null; fee: number; checkout: "in_app" | "stripe" } | null;
  explanation?: { text: string; source: "ai" | "template"; model: string | null };
  saidYesAt?: string | null;
  paidAt?: string | null;
  /** The address at arrest from the papers, offered for the client to confirm or change. */
  addressOnFile?: string | null;
  /** The mailing address the client gave when they said yes. */
  address?: string | null;
};

const money = (n: number) => `$${n.toLocaleString("en-US")}`;

/** The client's private page. It shows nothing about the case until they confirm two details from the file. */
/** Where the summary above came from: written automatically from the case review, or by the firm. */
export function summaryNote(source: "ai" | "template", lawyer: string): string {
  const from = source === "ai" ? "Written automatically from your attorney's case review." : "From your attorney's case review.";
  return `${from} ${lawyer} reviews everything before anything is filed, and the court makes the final decision.`;
}

export function Portal({ token }: { token: string }) {
  const key = `portal:${token}`;
  const [hello, setHello] = useState<Hello | null>(null);
  const [details, setDetails] = useState<Details | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** The mailing address the client confirms on the yes step; starts from the one on file. */
  const [address, setAddress] = useState<string | null>(null);
  /** Back from Stripe checkout, before the webhook has recorded the payment. */
  const [confirming, setConfirming] = useState(false);
  const returnedFromCheckout = new URLSearchParams(location.hash.split("?")[1] ?? "").get("paid") === "1";
  const session = () => sessionStorage.getItem(key) ?? "";

  useEffect(() => {
    const before = document.title;
    document.title = "Secure client page";
    return () => {
      document.title = before;
    };
  }, []);

  useEffect(() => {
    call<Hello>("GET", `/api/portal/${token}`)
      .then((h) => {
        setHello(h);
        if (session()) {
          return call<Details>("GET", `/api/portal/${token}/details`, undefined, { "x-portal-session": session() }).then((d) => {
            setDetails(d);
            if (returnedFromCheckout && !d.paidAt) setConfirming(true);
          });
        }
      })
      .catch((e: unknown) => {
        if (!hello) setError(e instanceof Error ? e.message : String(e));
        sessionStorage.removeItem(key);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // While a payment is being confirmed, check again until it shows as paid.
  useEffect(() => {
    if (!confirming) return;
    const t = setInterval(() => {
      if (!session()) return;
      call<Details>("GET", `/api/portal/${token}/details`, undefined, { "x-portal-session": session() })
        .then((d) => {
          setDetails(d);
          if (d.paidAt) setConfirming(false);
        })
        .catch(() => {});
    }, 3000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirming, token]);

  const act = async (path: "yes" | "pay") => {
    setBusy(true);
    setError(null);
    try {
      const body = path === "yes" ? { address: (address ?? details?.addressOnFile ?? "").trim() } : {};
      const r = await call<Details & { checkoutUrl?: string }>("POST", `/api/portal/${token}/${path}`, body, { "x-portal-session": session() });
      if (r.checkoutUrl) {
        location.assign(r.checkoutUrl);
        return;
      }
      setDetails(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const step = !details ? 1 : !details.saidYesAt ? 2 : !details.paidAt ? 3 : 4;

  return (
    <div className="portal">
      <div className="portal-brand">
        <span className="brand-mark">
          <Scale size={18} strokeWidth={2.2} />
        </span>
        {hello?.firm.name ?? "Secure client page"}
      </div>
      <div className="portal-card">
        {!hello && !error && (
          <p className="muted" style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <LoaderCircle size={16} className="spin" /> Loading…
          </p>
        )}
        {!hello && error && (
          <>
            <h1>This link isn't working</h1>
            <p>{error}</p>
          </>
        )}
        {hello && (
          <>
            <div className="steps" aria-hidden="true">
              {[1, 2, 3, 4].map((n) => (
                <span key={n} className={n <= step ? "on" : ""} />
              ))}
            </div>
            {step === 1 && <Verify token={token} hello={hello} onDone={(s, d) => (sessionStorage.setItem(key, s), setDetails(d))} />}
            {details && step > 1 && !details.offer && (
              <>
                <h1>Thanks, {hello.firstName}</h1>
                <p>We're still reviewing your file. {hello.firm.lawyer} will contact you directly.</p>
              </>
            )}
            {details?.offer && step === 2 && (
              <>
                <h1>{details.offer.status === "eligible" ? "Good news: you may qualify now" : `You may qualify starting ${fmtFull(details.offer.eligibleOn)}`}</h1>
                <p style={{ whiteSpace: "pre-wrap" }}>{details.explanation?.text}</p>
                <div className="fee">
                  <span>Flat fee, everything included</span>
                  <b>{money(details.offer.fee)}</b>
                </div>
                <label className="portal-address">
                  <span>Your mailing address</span>
                  <input
                    className="input"
                    autoComplete="street-address"
                    maxLength={200}
                    value={address ?? details.addressOnFile ?? ""}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Street, city, state and ZIP"
                  />
                  <small>The court mails its order here. Change it if you've moved.</small>
                </label>
                <div className="actions">
                  <button className="btn primary" type="button" disabled={busy || !(address ?? details.addressOnFile ?? "").trim()} onClick={() => act("yes")}>
                    {busy ? <LoaderCircle size={16} className="spin" /> : <CircleCheck size={16} />} Yes, go ahead
                  </button>
                  <a className="btn ghost" href={`tel:${hello.firm.phone.replace(/[^0-9]/g, "")}`}>
                    Call {hello.firm.phone} first
                  </a>
                </div>
                <p className="muted" style={{ fontSize: 12, marginTop: 14 }}>
                  {summaryNote(details.explanation?.source ?? "template", hello.firm.lawyer)}
                </p>
              </>
            )}
            {details?.offer && step === 3 && confirming && (
              <>
                <h1>Thanks. Your payment is being confirmed.</h1>
                <p>This page updates on its own once the payment clears.</p>
              </>
            )}
            {details?.offer && step === 3 && !confirming && (
              <>
                <h1>Last step: the fee</h1>
                <p>
                  Thanks, {hello.firstName}. Once the fee is paid, {hello.firm.lawyer} prepares your petition and tells you when it's filed.
                </p>
                <div className="fee">
                  <span>Flat fee</span>
                  <b>{money(details.offer.fee)}</b>
                </div>
                <div className="box amber" style={{ marginTop: 0, marginBottom: 14 }}>
                  <div className="box-title">
                    <Lock size={15} /> Checkout
                  </div>
                  <p style={{ margin: "4px 0 0", fontSize: 13 }}>
                    {details.offer.checkout === "stripe"
                      ? "You'll pay on Stripe's secure checkout page, then come back here."
                      : "Checkout in this app records your payment. You won't be asked for card details."}
                  </p>
                </div>
                <button className="btn primary" type="button" disabled={busy} onClick={() => act("pay")}>
                  {busy ? <LoaderCircle size={16} className="spin" /> : <CircleCheck size={16} />} Pay {money(details.offer.fee)}
                </button>
              </>
            )}
            {details?.offer && step === 4 && (
              <>
                <h1>You're all set, {hello.firstName}</h1>
                <p>
                  {hello.firm.lawyer} will prepare your petition
                  {details.offer.status === "waiting" && details.offer.eligibleOn ? ` and file it once you qualify on ${fmtFull(details.offer.eligibleOn)}` : ""}. We'll keep you
                  posted by email. Questions? Call {hello.firm.phone}.
                </p>
              </>
            )}
            {error && step > 1 && <p className="err">{error}</p>}
          </>
        )}
      </div>
      <p className="portal-foot">
        Expunction AI sample firm. Every person and case here is fictional.
        <br />
        Not interested? Reply STOP to our email and we won't contact you again.
      </p>
    </div>
  );
}

function Verify({ token, hello, onDone }: { token: string; hello: Hello; onDone: (session: string, d: Details) => void }) {
  const [lastName, setLastName] = useState("");
  const [dob, setDob] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(hello.locked);
  const sample = hello.sample;

  if (!hello.canVerify || locked) {
    return (
      <>
        <h1>Hi {hello.firstName}</h1>
        <p>
          {locked ? "This page is locked after too many tries." : "We can't confirm who you are online."} Please call {hello.firm.name} at {hello.firm.phone}, and we'll
          help you directly.
        </p>
      </>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await call<Details & { session: string }>("POST", `/api/portal/${token}/verify`, { lastName, dob });
      const { session, ...d } = r;
      onDone(session, d);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/too many/i.test(msg)) setLocked(true);
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <h1>Hi {hello.firstName}</h1>
      <p>For your privacy, please confirm two details from our file before we share anything.</p>
      {sample && (
        <div className="box amber" style={{ marginTop: 12, marginBottom: 0 }}>
          <div className="box-title">
            <FlaskConical size={15} /> For testing
          </div>
          <p style={{ margin: "4px 0 8px", fontSize: 13 }}>This is a fictional sample client, so the details to type are shown beside each box.</p>
          <button
            className="btn"
            type="button"
            onClick={() => {
              setLastName(sample.lastName);
              setDob(sample.dateOfBirth);
            }}
          >
            Fill in the sample details
          </button>
        </div>
      )}
      <div style={{ display: "grid", gap: 12, margin: "16px 0" }}>
        <label className="field">
          <span className="field-head">
            Last name {sample && <small className="sample-hint">For testing: {sample.lastName}</small>}
          </span>
          <input className="input" autoComplete="family-name" value={lastName} onChange={(e) => setLastName(e.target.value)} required />
        </label>
        <label className="field">
          <span className="field-head">
            Date of birth {sample && <small className="sample-hint">For testing: {usDate(sample.dateOfBirth)}</small>}
          </span>
          <input className="input" type="date" value={dob} onChange={(e) => setDob(e.target.value)} required />
        </label>
      </div>
      {error && <p className="err">{error}</p>}
      <button className="btn primary" type="submit" disabled={busy || !lastName || !dob}>
        {busy ? <LoaderCircle size={16} className="spin" /> : <Lock size={16} />} {busy ? "Checking, and preparing your summary…" : "Confirm it's me"}
      </button>
    </form>
  );
}
