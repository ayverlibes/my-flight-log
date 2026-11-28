import { useState } from 'react';
import './InstallHint.scss';

const KEY = 'my-flight-log:install-hint-dismissed';

/** iPhone/iPad Safari has no install button, so explain how to add the app to the home screen. */
function shouldShow(): boolean {
  const ua = navigator.userAgent;
  const iOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  let dismissed = false;
  try {
    dismissed = localStorage.getItem(KEY) === '1';
  } catch {
    /* storage blocked */
  }
  return iOS && !standalone && !dismissed;
}

export default function InstallHint() {
  const [show, setShow] = useState(shouldShow);
  if (!show) return null;
  const dismiss = () => {
    setShow(false);
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      /* storage blocked */
    }
  };
  return (
    <div className="install-hint" role="note">
      <img src="icons/apple-touch-icon.png" alt="" />
      <p>
        <b>Get the app:</b> tap <ShareIcon /> <b>Share</b>, then <b>Add to Home Screen</b>.
      </p>
      <button onClick={dismiss} aria-label="Dismiss">✕</button>
    </div>
  );
}

function ShareIcon() {
  return (
    <svg className="share" viewBox="0 0 20 24" aria-label="Share" role="img">
      <path d="M10 2v13M6 6l4-4 4 4M4 10H2v12h16V10h-2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
