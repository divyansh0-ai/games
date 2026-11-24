import './index.css';

import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

// The small view shown in the feed. Kept light: no game code is loaded here.
export const Splash = () => {
  return (
    <div className="flex flex-col justify-center items-center min-h-screen gap-4 px-4 bg-[#0a1424] text-[#e8eef7]">
      <svg viewBox="0 0 120 80" className="w-40 h-auto" aria-hidden="true">
        <polygon points="60,14 120,0 120,28" fill="#ffe9a3" opacity="0.25" />
        <polygon points="52,76 68,76 64,26 56,26" fill="#e8e2d4" />
        <polygon points="54,60 66,60 65,50 55,50" fill="#c2453b" />
        <rect x="55" y="14" width="10" height="11" rx="2" fill="#ffe9a3" />
        <polygon points="53,14 67,14 60,7" fill="#c2453b" />
        <path d="M0 74 Q 15 70 30 74 T 60 74 T 90 74 T 120 74 V80 H0 Z" fill="#10223b" />
      </svg>
      <div className="text-center">
        <h1 className="text-2xl font-semibold">Lightkeeper</h1>
        <p className="mt-1 text-sm text-[#9fb3cc]">
          Bend the light. Bring every ship home.
        </p>
      </div>
      <button
        className="h-10 px-6 rounded-full bg-[#ffd66e] text-[#1b1606] font-semibold cursor-pointer hover:bg-[#ffe08d]"
        onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
      >
        Light the coast
      </button>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
