/** Airline logo from public/airlines; hidden when there's no logo file for that airline. */
export default function AirlineLogo({ code, className }: { code: string; className?: string }) {
  return (
    <img
      className={className}
      src={`airlines/${code}.png`}
      alt=""
      onError={(e) => (e.currentTarget.style.visibility = 'hidden')}
    />
  );
}
