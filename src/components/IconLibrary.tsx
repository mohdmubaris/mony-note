import { motion } from 'framer-motion'
import { useMemo, useState } from 'react'
import { Icon } from './Icon'

/**
 * Icon library for categories, accounts and goals: ~450 icons in groups, searchable by name,
 * with recently used ones first. Each entry is "icon keywords".
 */
const RAW: [string, string, string][] = [
  ['food', '🍔 Food & drink', '🍽️ food meal dinner plate|🍔 burger fast food|🍟 fries fast food eating out|🍕 pizza|🌭 hotdog|🥪 sandwich lunch|🌮 taco mexican|🌯 wrap shawarma|🥙 falafel kebab|🍜 noodles ramen|🍝 pasta spaghetti|🍛 curry rice biryani|🍣 sushi japanese|🍱 bento lunch box|🥟 dumpling momos|🍚 rice|🥗 salad healthy|🍲 soup stew|🍳 breakfast egg cooking|🥞 pancakes breakfast|🥐 croissant bakery|🍞 bread bakery|🥯 bagel|🧇 waffle|🥩 meat steak butcher|🍗 chicken|🍖 meat bbq|🦐 shrimp seafood|🐟 fish|🧀 cheese dairy|🥚 eggs|🥛 milk dairy|🍰 cake dessert|🎂 birthday cake|🧁 cupcake|🍩 donut|🍪 cookie snacks|🍫 chocolate sweets|🍬 candy sweets|🍭 lollipop|🍦 ice cream|🍿 popcorn snacks movies|🥨 pretzel snacks|☕ coffee cafe|🍵 tea|🧋 bubble tea boba|🥤 soft drink soda juice|🧃 juice box|🍺 beer|🍻 drinks bar|🍷 wine|🥂 celebration champagne|🍸 cocktail bar|💧 water|🛒 groceries supermarket cart|🧺 basket market|🍎 fruit apple|🍌 banana fruit|🍉 watermelon fruit|🍇 grapes fruit|🍓 strawberry|🥑 avocado|🥦 vegetables broccoli|🥕 carrot vegetables|🌽 corn|🍅 tomato|🧂 spices salt|🫒 olive oil|🥫 canned food|🍯 honey|🧈 butter|🛍️ market'],
  ['shop', '🛍️ Shopping', '🛍️ shopping bags|🛒 cart|🏬 mall department store|🏪 convenience store shop|👕 clothes tshirt|👖 jeans pants|👗 dress fashion|👚 blouse clothes|🧥 jacket coat|👔 shirt tie office|🩳 shorts|👙 swimwear|🧦 socks|🧣 scarf|🧤 gloves|👟 shoes sneakers|👠 heels shoes|👞 shoes formal|🥾 boots|👜 handbag|👛 purse wallet|🎒 backpack bag school|💼 briefcase work|🕶️ sunglasses|👓 glasses optician|⌚ watch|💍 ring jewellery|💎 diamond jewellery|📿 beads|💄 makeup lipstick beauty|💅 nails manicure|🧴 lotion skincare cosmetics|🧼 soap|🪒 razor shaving|💈 barber haircut salon|💇 haircut salon|🧖 spa sauna|🌸 perfume flowers|🎀 gift ribbon|📦 package delivery online order|🏷️ tag label sale|🧾 receipt bill|🪞 mirror|🛋️ furniture sofa|🪑 chair furniture|🛏️ bed mattress|🖼️ decor frame|🧸 toys teddy|🪀 toy|🎁 gift present'],
  ['transport', '🚗 Transport', '🚗 car|🚕 taxi cab|🚙 suv car|🚌 bus|🚎 trolleybus|🚐 van|🚚 truck moving delivery|🏍️ motorbike|🛵 scooter|🚲 bicycle bike|🛴 kick scooter|🚇 metro subway|🚆 train|🚄 high speed train|🚊 tram|🚂 train steam|✈️ flight plane airline|🛫 departure flight|🚁 helicopter|🚢 ship cruise|⛴️ ferry|🛥️ boat|⛵ sailboat|⛽ fuel petrol gas station|🔌 ev charging electric|🅿️ parking|🛣️ highway toll road|🚦 traffic|🚧 roadworks|🔧 car repair service mechanic|🛞 tyres wheel|🧽 car wash|🪪 license id registration|🚨 fine penalty police|🧳 luggage travel|🗺️ map trip|🚀 rocket'],
  ['home', '🏠 Home & bills', '🏠 home house rent|🏡 house garden|🏢 apartment building office|🏘️ neighbourhood|🔑 keys rent deposit|🏦 bank loan mortgage emi|💡 electricity bulb utilities|⚡ electricity power|💧 water bill|🔥 gas heating|❄️ ac cooling|🌡️ heating thermostat|📶 internet wifi|📡 tv cable satellite|📱 mobile phone bill|☎️ landline phone|📺 tv subscription|🧹 cleaning|🧺 laundry|🧼 cleaning supplies|🪣 bucket cleaning|🧯 safety|🛠️ repairs tools maintenance|🔨 hammer diy|🪛 screwdriver diy|🪜 ladder|🔧 plumbing repair|🚿 shower bathroom|🛁 bath|🚽 toilet|🪴 plants garden|🌱 garden seeds|🌳 tree garden|🏊 pool|🛡️ insurance home|📮 post mail|🗑️ garbage waste|🐜 pest control'],
  ['health', '💊 Health', '💊 medicine pharmacy pills|🏥 hospital|🩺 doctor checkup|🦷 dentist teeth|👁️ eye optician|🩹 first aid bandage|💉 vaccine injection|🧬 lab tests|🩸 blood test|🧠 therapy mental health|🧘 yoga meditation|🏋️ gym fitness workout|🤸 exercise|🏃 running|🚴 cycling|🏊 swimming|🥗 diet healthy|🍎 nutrition|💤 sleep|🧴 skincare|🩼 crutch injury|♿ disability care|🤰 pregnancy|👶 baby|🍼 baby formula|🧷 diapers baby|🧑‍⚕️ doctor|🛡️ health insurance'],
  ['fun', '🎬 Fun', '🎬 movies cinema|🍿 movies snacks|🎟️ tickets event|🎫 tickets|🎭 theatre show|🎤 concert karaoke|🎧 music headphones spotify|🎵 music|🎸 guitar music|🎹 piano|🎮 games gaming playstation xbox|🕹️ arcade games|🎲 board games|♟️ chess|🧩 puzzle|🎨 art painting hobby|🖌️ painting|📷 camera photography|🎯 darts goals|🎳 bowling|🎰 casino|🎉 party celebration|🎊 party|🎈 balloons party|🪅 party|🥳 party|🎆 fireworks festival|🎄 christmas|🎃 halloween|🕌 mosque ramadan eid|🪔 diwali|🏖️ beach holiday|🏕️ camping|⛺ camping tent|🏞️ park nature|🎡 theme park|🎢 roller coaster|🎠 carousel|📚 books reading|📖 book|📰 news magazine|📺 streaming netflix|🍹 drinks night out|💃 dance|🎪 circus'],
  ['travel', '✈️ Travel', '✈️ flights|🧳 luggage|🏨 hotel stay|🛎️ hotel room service|🗺️ trip|🧭 travel|🏝️ island vacation|🏖️ beach|🏔️ mountains|🗼 sightseeing|🗽 tourism|🕌 mosque|⛩️ temple|🎒 backpacking|🛂 visa passport|🛃 customs|🛄 baggage|💱 currency exchange|🚕 taxi|🚌 tour bus|🚢 cruise|🌍 world|🌏 asia|🌎 americas|📸 photos|🎫 attractions'],
  ['money', '💰 Money', '💰 money savings|💵 cash dollar|💴 yen|💶 euro|💷 pound|💸 spending|🪙 coins|💳 card credit|🏦 bank|🏧 atm withdrawal|💹 investment stocks|📈 growth profit|📉 loss|🐷 piggy savings|🧾 bills invoice|📃 statement|📊 budget report|🤝 loan friend|💼 salary business|💻 freelance|🏪 business shop|🎁 gift money|↩️ refund|🔁 subscription recurring|🛡️ insurance|📑 taxes|🏛️ government tax fees|⚖️ legal|🧮 accounting|🪪 id fees|🎗️ charity donation|🤲 zakat sadaqa charity|❤️ donation|💎 gold valuables|🥇 gold|🏆 bonus prize|🎰 lottery'],
  ['work', '💼 Work & study', '💼 work office|💻 laptop computer|🖥️ desktop pc|⌨️ keyboard|🖨️ printer|📱 phone|📞 calls|📧 email|📎 office supplies|✏️ stationery|📝 notes|📒 notebook|📐 tools|🗂️ files|📌 pin|🏫 school|🎓 education graduation tuition|📚 books study|🧪 science lab|🔬 lab|🧑‍💻 developer|👩‍🏫 teacher|🧑‍🔧 worker|👷 construction|🚜 farm|🏗️ construction|☁️ cloud software|🔐 security|🧾 invoice|🤝 meeting client|🪪 badge'],
  ['people', '👨‍👩‍👧 People', '👨‍👩‍👧 family|👪 family|👶 baby kids|🧒 child kids|👦 boy son|👧 girl daughter|👩 woman|👨 man|👵 grandma parents|👴 grandpa parents|💑 couple|💍 wedding|💒 wedding|👰 bride|🤵 groom|🧑‍🤝‍🧑 friends|🫂 support|🙏 prayer charity|🕌 mosque|⛪ church|🛕 temple|🎓 graduation|🎁 gifts|🎂 birthday|❤️ love|💝 gift love|🤗 care|🧑‍🍼 childcare nanny|🏫 school fees|🧸 toys kids'],
  ['pets', '🐶 Pets & nature', '🐶 dog pet|🐱 cat pet|🐰 rabbit|🐹 hamster|🐦 bird|🐠 fish aquarium|🐢 turtle|🐴 horse|🦮 dog walking|🐾 pet care vet|🦴 pet food|🌳 tree|🌸 flowers|🌻 sunflower|🌵 cactus|🍀 luck|🌿 herbs|🌊 sea|☀️ sun|🌙 moon|⭐ star|🌈 rainbow|❄️ snow|🔥 fire'],
  ['sport', '⚽ Sports', '⚽ football soccer|🏀 basketball|🏏 cricket|🎾 tennis|🏸 badminton|🏐 volleyball|🏈 american football|⚾ baseball|🏓 table tennis|🥊 boxing|🥋 martial arts|⛳ golf|🏌️ golf|🎿 ski|🏂 snowboard|🛹 skate|🏄 surfing|🤿 diving|🎣 fishing|🧗 climbing|🚣 rowing|🏇 horse riding|🏋️ gym|🏆 trophy|🥇 medal|🎽 jersey sportswear|👟 running shoes'],
  ['tech', '📱 Tech', '📱 phone mobile|💻 laptop|🖥️ computer|⌚ smartwatch|🎧 headphones|📷 camera|🎮 console|🖱️ mouse|⌨️ keyboard|🔋 battery|🔌 charger|💾 storage|📀 disc|📡 satellite|🛰️ satellite|🤖 robot ai|☁️ cloud storage|🔐 password vpn|📲 apps app store|🌐 web domain hosting|✉️ email'],
  ['symbols', '✨ Symbols', '✨ sparkle other|⭐ star favourite|❤️ heart|🧡 orange heart|💛 yellow heart|💚 green heart|💙 blue heart|💜 purple heart|🖤 black heart|🤍 white heart|🔴 red|🟠 orange|🟡 yellow|🟢 green|🔵 blue|🟣 purple|⚫ black|⚪ white|🔶 diamond|🔷 diamond|✅ done check|❌ cross|⚠️ warning|❗ important|❓ question|💯 hundred|🔔 bell|📌 pin|🏷️ tag|📦 other box misc|🔖 bookmark|♻️ recycle|🆕 new|🆓 free|🔝 top|⏰ alarm time|📅 calendar|🗓️ planner|⏳ waiting'],
]

export interface LibIcon {
  e: string
  k: string
  g: string
}
const GROUPS = RAW.map(([id, label]) => ({ id, label }))
const ALL: LibIcon[] = (() => {
  const seen = new Set<string>()
  const out: LibIcon[] = []
  for (const [id, , list] of RAW)
    for (const item of list.split('|')) {
      const [e, ...k] = item.split(' ')
      if (seen.has(e)) continue
      seen.add(e)
      out.push({ e, k: k.join(' ').toLowerCase(), g: id })
    }
  return out
})()
export const ICON_COUNT = ALL.length

const RECENT_KEY = 'icon-recent'
const recent = (): string[] => JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
function remember(e: string) {
  localStorage.setItem(RECENT_KEY, JSON.stringify([e, ...recent().filter((x) => x !== e)].slice(0, 16)))
}

/** Searchable icon library (drop-in for the old emoji grid) */
export function IconLibrary({ value, onPick, color = 'var(--accent)', height = 300 }: { value?: string; onPick: (e: string) => void; color?: string; height?: number }) {
  const [q, setQ] = useState('')
  // always open on "All" (recently used first): opening on "Recent" showed one icon and looked like there were no others
  const [group, setGroup] = useState<string>('all')
  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (s) return ALL.filter((i) => i.k.includes(s) || i.e === s)
    if (group === 'recent') return recent().map((e) => ALL.find((i) => i.e === e) ?? { e, k: '', g: '' })
    if (group === 'all') {
      const r = recent()
      return [...r.map((e) => ALL.find((i) => i.e === e)).filter((i): i is LibIcon => !!i), ...ALL.filter((i) => !r.includes(i.e))]
    }
    return ALL.filter((i) => i.g === group)
  }, [q, group])
  const pick = (e: string) => {
    remember(e)
    onPick(e)
  }
  return (
    <div className="iconlib">
      <div className="iconlib-search">
        <Icon name="search" size={17} />
        <input placeholder={`Search ${ALL.length} icons: coffee, rent, gym, salary…`} value={q} onChange={(e) => setQ(e.target.value)} />
        {q && (
          <button aria-label="Clear search" onClick={() => setQ('')}>
            <Icon name="close" size={16} />
          </button>
        )}
      </div>
      {!q && (
        <div className="chips iconlib-groups">
          {recent().length > 0 && (
            <button className={`chip${group === 'recent' ? ' on' : ''}`} onClick={() => setGroup('recent')}>
              🕘 Recent
            </button>
          )}
          <button className={`chip${group === 'all' ? ' on' : ''}`} onClick={() => setGroup('all')}>
            All
          </button>
          {GROUPS.map((g) => (
            <button key={g.id} className={`chip${group === g.id ? ' on' : ''}`} onClick={() => setGroup(g.id)}>
              {g.label}
            </button>
          ))}
        </div>
      )}
      <div className="iconlib-grid" style={{ maxHeight: height }}>
        {list.map((i) => (
          <motion.button
            key={i.e}
            whileTap={{ scale: 0.8 }}
            title={i.k}
            aria-label={i.k || i.e}
            className={value === i.e ? 'on' : ''}
            style={value === i.e ? ({ '--c': color } as React.CSSProperties) : undefined}
            onClick={() => pick(i.e)}
          >
            {i.e}
          </motion.button>
        ))}
        {!list.length && <div className="muted iconlib-empty">No icon for “{q}”. Try another word.</div>}
      </div>
    </div>
  )
}
