import { useState } from 'react';
import './AirlineLogo.scss';

/** Airline logo from public/airlines; airlines without a logo file get a badge with their code. */
export default function AirlineLogo({ code, className = '' }: { code: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span className={`airline-badge ${className}`} aria-hidden="true">
        {code}
      </span>
    );
  }
  return <img className={className} src={`airlines/${code}.png`} alt="" onError={() => setFailed(true)} />;
}
