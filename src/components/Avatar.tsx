"use client";

import { useState } from "react";

const AVATAR_GRADIENTS = [
  "from-blue-500 to-indigo-600",
  "from-emerald-500 to-teal-600",
  "from-violet-500 to-purple-600",
  "from-rose-500 to-pink-600",
  "from-amber-500 to-orange-600",
  "from-cyan-500 to-sky-600",
  "from-fuchsia-500 to-pink-600",
  "from-indigo-500 to-blue-600",
];

function getGradientForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

interface AvatarProps {
  name: string;
  src?: string;
  size?: "sm" | "md";
}

export function Avatar({ name, src, size = "md" }: AvatarProps) {
  const [imgError, setImgError] = useState(false);
  const sizeClass =
    size === "sm" ? "h-6 w-6 text-[10px]" : "h-9 w-9 text-xs";

  if (src && !imgError) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={name}
        onError={() => setImgError(true)}
        className={`${sizeClass} rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700`}
      />
    );
  }

  const gradient = getGradientForName(name);
  return (
    <div
      className={`${sizeClass} rounded-full bg-gradient-to-br ${gradient} text-white font-semibold flex items-center justify-center shrink-0 shadow-xs`}
    >
      {getInitials(name)}
    </div>
  );
}
