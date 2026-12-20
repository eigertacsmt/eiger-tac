interface LoadingScreenProps {
  fadingOut: boolean;
}

export function LoadingScreen({ fadingOut }: LoadingScreenProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading Eigertac monitoring STO"
      className={`fixed inset-0 z-[100] bg-slate-900 text-white flex flex-col items-center justify-center px-6 transition-opacity duration-300 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="flex flex-col items-center text-center max-w-xs w-full">
        <img
          src={`${import.meta.env.BASE_URL}assets/favicon.jpeg`}
          alt="Eigertac monitoring STO"
          className="w-16 h-16 rounded-xl object-cover border border-slate-700 shadow-lg mb-4"
        />
        <h1 className="text-base font-semibold tracking-tight text-white">
          Eigertac monitoring STO
        </h1>
        <p className="text-xs text-slate-400 mt-1">Preparing workspace…</p>

        <div className="w-full h-1 bg-slate-800 rounded-full overflow-hidden mt-5">
          <div className="h-full w-full bg-blue-500 rounded-full animate-splash-progress" />
        </div>
      </div>

      <p className="absolute bottom-6 text-[11px] text-slate-500 text-center px-4">
        owner, published, and monitoring by Nadhif
      </p>
    </div>
  );
}
