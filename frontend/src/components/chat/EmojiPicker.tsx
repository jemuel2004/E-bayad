import { Clock } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const CATEGORIES: { id: string; label: string; icon: string; emojis: string }[] = [
  {
    id: "smileys",
    label: "Smileys",
    icon: "😀",
    emojis:
      "😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🤫 🤔 🤐 🤨 😐 😑 😶 😏 😒 🙄 😬 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🥵 🥶 🥴 😵 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 😮 😯 😲 😳 🥺 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 💀 💩 🤡 👻 👽 🤖",
  },
  {
    id: "gestures",
    label: "Gestures",
    icon: "👍",
    emojis:
      "👍 👎 👌 🤌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 🖖 👋 🤝 🙏 👏 🙌 👐 🤲 💪 ✍️ 💅 🤳 👀 👁️ 👂 👃 🧠 👄 💋 🙋 🙆 🙅 🤷 🤦 🙇 💁 🧏",
  },
  {
    id: "hearts",
    label: "Hearts",
    icon: "❤️",
    emojis:
      "❤️ 🧡 💛 💚 💙 💜 🤎 🖤 🤍 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟 ♥️ 💯 💢 💥 💫 💦 💨 🕊️ ✨ ⭐ 🌟 🔥 🎉 🎊",
  },
  {
    id: "nature",
    label: "Animals & nature",
    icon: "🐶",
    emojis:
      "🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐔 🐧 🐦 🐤 🦆 🦉 🐝 🦋 🐌 🐞 🐢 🐍 🐙 🐠 🐬 🐳 🦈 🐊 🐘 🦒 🐄 🐓 🌵 🌲 🌴 🌱 🌿 🍀 🍁 🍂 🌷 🌹 🌺 🌸 🌼 🌻 🌞 🌝 🌙 🌈 ☀️ ⛅ 🌧️ ⛈️ 🌊",
  },
  {
    id: "food",
    label: "Food & drink",
    icon: "🍔",
    emojis:
      "🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🥑 🍆 🥔 🥕 🌽 🌶️ 🥒 🥬 🍞 🧀 🥚 🍳 🥓 🍗 🍖 🌭 🍔 🍟 🍕 🥪 🌮 🌯 🍜 🍝 🍲 🍛 🍣 🍱 🥟 🍤 🍙 🍚 🍘 🍢 🍡 🍧 🍨 🍦 🥧 🍰 🎂 🍮 🍭 🍬 🍫 🍿 🍩 🍪 ☕ 🍵 🥤 🧋 🍺 🍻 🥂 🍷",
  },
  {
    id: "activities",
    label: "Activities",
    icon: "⚽",
    emojis:
      "⚽ 🏀 🏈 ⚾ 🎾 🏐 🏉 🎱 🏓 🏸 🥊 🎯 🎳 🎮 🕹️ 🎲 ♟️ 🧩 🎨 🎬 🎤 🎧 🎼 🎹 🥁 🎷 🎺 🎸 🎻 🏆 🥇 🥈 🥉 🏅 🎖️ 🎗️ 🎫 🎟️ 🏋️ 🚴 🏊 🤸 🧘",
  },
  {
    id: "travel",
    label: "Travel & places",
    icon: "🏠",
    emojis:
      "🏠 🏡 🏘️ 🏢 🏫 🏥 🏦 🏪 🏨 ⛪ 🕌 🏛️ 🏗️ 🧱 🛖 ⛺ 🌁 🌃 🏙️ 🌄 🌅 🌇 🌉 🚗 🚕 🚙 🚌 🚎 🏍️ 🛵 🚲 🛴 🛺 🚑 🚒 🚓 🚚 ✈️ 🚀 🛳️ ⛵ 🚤 ⚓ ⛽ 🚦 🗺️ 🧭 🏖️ 🏝️ ⛰️ 🌋",
  },
  {
    id: "objects",
    label: "Objects",
    icon: "💡",
    emojis:
      "💡 🔦 🕯️ 📱 💻 🖥️ ⌨️ 🖨️ 📷 📸 📹 🎥 📞 ☎️ 📺 📻 ⏰ ⌛ ⏳ 🔋 🔌 💸 💵 💰 💳 🧾 ✉️ 📩 📦 📫 📝 ✏️ 🖊️ 📌 📍 📎 🔗 📅 📆 📊 📈 📉 🗂️ 📁 🔑 🗝️ 🔒 🔓 🔨 🛠️ 🔧 🔩 🧰 🧹 🧺 🧻 🚿 🛁 🚽 🧼 🧴 🛏️ 🛋️ 🚪 🪑 🧊 🧯 🎁 🎈 🧸",
  },
  {
    id: "symbols",
    label: "Symbols",
    icon: "✅",
    emojis:
      "✅ ☑️ ✔️ ❌ ❎ ➕ ➖ ➗ ✖️ ❓ ❔ ❗ ❕ ‼️ ⁉️ ⚠️ 🚫 ⛔ 🔞 📵 🚭 ♻️ ⚡ 🔔 🔕 📢 📣 💬 💭 🗯️ 🆗 🆕 🆒 🆓 🆙 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ 🟥 🟧 🟨 🟩 🟦 🟪 ⬛ ⬜ 🔶 🔷 ▶️ ⏸️ ⏹️ ⏺️ ⏭️ ⏮️ 🔁 🔂 🔀 ⬆️ ⬇️ ⬅️ ➡️ ↩️ ↪️ 🔝 🔙",
  },
];

const RECENT_KEY = "ebayad:recent-emoji";
const RECENT_MAX = 24;

function readRecent(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((e) => typeof e === "string").slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

function rememberEmoji(emoji: string) {
  try {
    const next = [emoji, ...readRecent().filter((e) => e !== emoji)].slice(0, RECENT_MAX);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Recents are a convenience only.
  }
}

interface EmojiPickerProps {
  onPick: (emoji: string) => void;
  onClose: () => void;
  className?: string;
}

export function EmojiPicker({ onPick, onClose, className = "" }: EmojiPickerProps) {
  const [recent] = useState(readRecent);
  const [category, setCategory] = useState(recent.length ? "recent" : CATEGORIES[0].id);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDown(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose();
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const emojis =
    category === "recent"
      ? recent
      : (CATEGORIES.find((c) => c.id === category)?.emojis.split(" ") ?? []);

  return (
    <div
      ref={ref}
      className={`w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl ${className}`}
      role="dialog"
      aria-label="Emoji picker"
    >
      <div className="flex gap-0.5 overflow-x-auto border-b border-slate-100 px-2 py-1.5 scroll-thin">
        {recent.length > 0 && (
          <button
            type="button"
            onClick={() => setCategory("recent")}
            title="Recently used"
            className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg ${category === "recent" ? "bg-brand-50 text-brand-700" : "text-slate-400 hover:bg-slate-100"}`}
          >
            <Clock className="h-4 w-4" />
          </button>
        )}
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategory(c.id)}
            title={c.label}
            aria-label={c.label}
            className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-lg ${category === c.id ? "bg-brand-50" : "hover:bg-slate-100"}`}
          >
            {c.icon}
          </button>
        ))}
      </div>
      <p className="px-3 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
        {category === "recent" ? "Recently used" : CATEGORIES.find((c) => c.id === category)?.label}
      </p>
      <div className="grid max-h-60 grid-cols-8 gap-0.5 overflow-y-auto p-2 scroll-thin">
        {emojis.map((emoji, index) => (
          <button
            key={`${emoji}-${index}`}
            type="button"
            onClick={() => {
              rememberEmoji(emoji);
              onPick(emoji);
            }}
            className="flex h-9 w-full items-center justify-center rounded-lg text-[1.35rem] transition-transform hover:scale-110 hover:bg-slate-100"
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
}

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
