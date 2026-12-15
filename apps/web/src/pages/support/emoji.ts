/**
 * The emoji the picker offers, by group, each with the words it can be searched by. A hand-picked set of the ones people
 * react with, written out here so the picker needs nothing fetched or installed.
 */
const GROUPS: [string, string][] = [
  [
    'Smileys & people',
    `😀 grinning happy,😃 smiley happy,😄 smile happy laugh,😁 beaming grin,😆 laughing satisfied,😅 sweat smile relief,🤣 rolling floor laughing,😂 joy tears laughing,🙂 slight smile,🙃 upside down,🫠 melting,😉 wink,😊 blush happy,😇 innocent angel halo,🥰 love hearts,😍 heart eyes love,🤩 star struck wow,😘 kiss,😗 kissing,😚 kissing closed eyes,😋 yum tasty,😛 tongue,😜 wink tongue,🤪 zany crazy,😝 squint tongue,🤑 money,🤗 hug,🤭 oops giggle,🫢 gasp,🫣 peek,🤫 shush quiet,🤔 thinking hmm,🫡 salute yes sir,🤐 zipper mouth secret,🤨 raised eyebrow doubt,😐 neutral,😑 expressionless,😶 no mouth speechless,🫥 dotted invisible,😏 smirk,😒 unamused,🙄 eye roll,😬 grimace awkward,😮‍💨 exhale relief sigh,😌 relieved,😔 pensive sad,😪 sleepy,😴 sleeping zzz,😷 mask sick,🤒 thermometer sick,🤕 hurt bandage,🤢 nauseated,🤮 vomit,🤧 sneeze,🥵 hot,🥶 cold,🥴 woozy,😵 dizzy,🤯 mind blown,🤠 cowboy,🥳 party celebrate,😎 cool sunglasses,🤓 nerd,🧐 monocle inspect,😕 confused,🫤 unsure,😟 worried,🙁 frown,😮 surprised open mouth,😯 hushed,😲 astonished,😳 flushed embarrassed,🥺 pleading,🥹 holding back tears,😦 frowning,😨 fearful,😰 anxious,😥 sad relieved,😢 cry,😭 sob crying,😱 scream shock,😖 confounded,😣 persevere,😞 disappointed,😓 downcast sweat,😩 weary,😫 tired,🥱 yawn,😤 triumph huff,😡 rage angry,😠 angry,🤬 swearing,😈 devil,💀 skull dead,💩 poop,🤡 clown,👻 ghost,👽 alien,🤖 robot bot,🙈 see no evil,🙉 hear no evil,🙊 speak no evil`,
  ],
  [
    'Gestures',
    `👍 thumbs up yes agree +1,👎 thumbs down no disagree -1,👌 ok okay,🤌 pinched,🤏 small pinch,✌️ victory peace,🤞 fingers crossed luck,🫰 finger heart,🤟 love you,🤘 rock,🤙 call me,👈 left,👉 right,👆 up,👇 down,☝️ point up one,✋ raised hand stop,🤚 back of hand,🖐️ fingers splayed,🖖 vulcan,👋 wave hello bye,🫱 rightwards hand,👏 clap applause,🙌 raised hands hooray,🫶 heart hands,👐 open hands,🤲 palms up,🤝 handshake deal,🙏 pray please thanks,✍️ writing,💪 muscle strong,🧠 brain,👀 eyes looking seen,👁️ eye,🗣️ speaking,👤 person,👥 people,🙋 raising hand question,🙇 bow sorry,🤦 facepalm,🤷 shrug dunno,🧑‍💻 developer coder,🕵️ detective investigate,🧑‍🔧 mechanic fix`,
  ],
  [
    'Hearts & symbols',
    `❤️ red heart love,🧡 orange heart,💛 yellow heart,💚 green heart,💙 blue heart,💜 purple heart,🖤 black heart,🤍 white heart,🤎 brown heart,💔 broken heart,❤️‍🔥 heart fire,💕 two hearts,💯 hundred perfect,✅ check done yes,☑️ ballot check,✔️ tick,❌ cross no wrong,❎ cross box,⚠️ warning,🚫 prohibited,⛔ no entry stop,❓ question,❗ exclamation important,‼️ double exclamation,➕ plus,➖ minus,➡️ arrow right,⬅️ arrow left,⬆️ arrow up,⬇️ arrow down,🔁 repeat,🔄 refresh sync,🆗 ok button,🆕 new,🔴 red circle,🟠 orange circle,🟡 yellow circle,🟢 green circle,🔵 blue circle,🟣 purple circle,⚫ black circle,⚪ white circle,💬 speech comment,💭 thought,💤 zzz sleep,💥 boom collision,💫 dizzy star,💦 sweat drops,🔥 fire hot lit,✨ sparkles new,⭐ star,🌟 glowing star`,
  ],
  [
    'Work & objects',
    `🚀 rocket ship launch,🎉 party popper tada celebrate,🎊 confetti,🎈 balloon,🎁 gift,🏆 trophy win,🥇 first medal,🎯 target goal,💡 idea bulb,🔧 wrench fix,🔨 hammer build,🛠️ tools,⚙️ gear settings,🧰 toolbox,🐛 bug,🐞 ladybug bug,🧪 test tube,🔬 microscope,💻 laptop computer,🖥️ desktop,⌨️ keyboard,📱 phone mobile,☎️ telephone,📧 email,📨 incoming mail,📤 outbox sent,📥 inbox,📦 package ship,📝 memo note,📄 document,📊 chart bar,📈 chart up growth,📉 chart down,📅 calendar date,⏰ alarm clock,⏳ hourglass waiting,⌛ time up,📌 pin,📍 location,📎 paperclip,🔗 link,🔒 lock private,🔓 unlock,🔑 key,🔍 search magnify,🔔 bell notify,🔕 bell off mute,📣 megaphone announce,🚨 siren urgent alert,🚧 construction wip,🗑️ trash delete,💰 money bag,💳 card payment,🧾 receipt,🏁 finish flag,🚩 red flag`,
  ],
  [
    'Food & nature',
    `☕ coffee,🍵 tea,🍺 beer,🍻 cheers beers,🥂 toast champagne,🍕 pizza,🍔 burger,🍪 cookie,🍰 cake,🎂 birthday cake,🍩 donut,🍎 apple,🍌 banana,🍿 popcorn,🐶 dog,🐱 cat,🦊 fox,🐻 bear,🐼 panda,🦁 lion,🐯 tiger,🐮 cow,🐷 pig,🐸 frog,🐵 monkey,🐔 chicken,🐧 penguin,🐦 bird,🦉 owl,🦄 unicorn,🐝 bee,🐢 turtle slow,🐍 snake,🐙 octopus,🐳 whale,🌱 seedling grow,🌳 tree,🌵 cactus,🌸 blossom flower,🌹 rose,🌞 sun,🌙 moon,🌈 rainbow,⚡ lightning fast,❄️ snowflake,🌊 wave,🌍 globe world`,
  ],
];

export const EMOJI_GROUPS = GROUPS.map(([title, list]) => ({
  title,
  emoji: list.split(',').map((entry) => {
    const [char, ...words] = entry.split(' ');
    return { char: char!, words: words.join(' ') };
  }),
}));

const USED = 'grids.emoji.used';
/** Until someone has reacted on this device. */
const USUAL = ['👍', '👎', '😄', '🎉', '😕', '❤️', '🚀', '👀', '✅'];

const counts = (): Record<string, number> => {
  try {
    return JSON.parse(localStorage.getItem(USED) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
};

/** The ones this person reaches for, most used first, then the usual ones. */
export function frequentEmoji(): string[] {
  const used = Object.entries(counts())
    .sort((a, b) => b[1] - a[1])
    .map(([char]) => char);
  return [...new Set([...used, ...USUAL])].slice(0, 18);
}

export function rememberEmoji(char: string) {
  const all = counts();
  all[char] = (all[char] ?? 0) + 1;
  try {
    localStorage.setItem(USED, JSON.stringify(all));
  } catch {
    /* storage unavailable: nothing to remember it in */
  }
}
