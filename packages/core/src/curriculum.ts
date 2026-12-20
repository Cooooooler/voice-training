import type {
  CatKey,
  Category,
  Checkin,
  DayItem,
  Dim,
  Exercise,
  Phase,
  Plan,
  PlanDay,
  Profile,
  ScoreKey,
  Scores,
} from '@vt/shared';

export const CATS: Record<CatKey, Category> = {
  relax: {
    name: '放松与热身',
    color: '#6aa9ff',
    note: '先把挤压清掉，任何训练在挤喉状态下做都是负收益',
  },
  size: {
    name: '共鸣与声道大小',
    color: '#ff8fb1',
    note: '主战场。决定听起来像不像，而不是音高',
  },
  pitch: {
    name: '音高与音域',
    color: '#ffc46b',
    note: '抬的是习惯音高和下限，不是假声上限',
  },
  melody: {
    name: '语调与旋律',
    color: '#9be36b',
    note: '句尾不下坠，是最容易被听出来的标记之一',
  },
  artic: {
    name: '咬字与口型',
    color: '#c79bff',
    note: '舌尖前、少圆唇、软起音',
  },
  carry: {
    name: '迁移与真实场景',
    color: '#6be0d0',
    note: '练会了不等于说得出来',
  },
  nonverb: {
    name: '非语言发声',
    color: '#ff9f6b',
    note: '笑、咳、应答词会自动退回旧声音',
  },
};

export const DIMS: Dim[] = [
  { key: 'size', label: '共鸣/音色', cat: 'size' },
  { key: 'pitch', label: '音高', cat: 'pitch' },
  { key: 'melody', label: '语调旋律', cat: 'melody' },
  { key: 'artic', label: '咬字口型', cat: 'artic' },
  { key: 'comfort', label: '舒适与耐力', cat: 'relax' },
];

export const EX: Exercise[] = [
  {
    id: 'R1',
    cat: 'relax',
    lvl: 1,
    min: 3,
    title: '颈肩下颌释放',
    why: '下颌与舌骨上肌群紧张会直接把音色压回胸腔位。',
    steps: [
      '肩部耸起吸气、放下呼气，做 5 次',
      '下巴画小圈，左右各 5 圈，力度只到「有感觉」',
      '用指腹从耳前沿下颌线推到下巴，每侧 30 秒',
      '手指轻放在喉结两侧，做 3 次「张口—放松」，确认喉位没有上抬',
    ],
    check: '结束时脖子前侧没有绷起的硬条，也就是胸锁乳突肌没有鼓出。',
  },
  {
    id: 'R2',
    cat: 'relax',
    lvl: 1,
    min: 3,
    title: '打嘟（lip trill）滑音',
    why: '半封闭声道振动，最省力的热身，能立刻让声带振动变轻。',
    steps: [
      '双唇放松吹气出声，做出「嘟——」的颤动',
      '保持颤动，从中音滑到高音再滑回，5 次',
      '颤动状态下读 5 个短词',
      '颤动状态下滑一个五度，落回时不要断',
    ],
    check: '颤动全程不断裂；断了就说明气太冲或唇太紧。',
  },
  {
    id: 'R3',
    cat: 'relax',
    lvl: 1,
    min: 3,
    title: '吸管发声（SOVT）',
    why: '狭窄声道回压让声带在低耗状态下振动，是嗓音治疗的标准热身。',
    steps: [
      '找一根细吸管（奶茶吸管偏粗，越细越好），含住一端',
      '对着吸管发「呜——」，音高随意，保持 5 秒，做 5 次',
      '把音高从低滑到高，再从高滑回低，3 次',
      '最后 1 分钟在吸管上唱 3 个字的短句',
    ],
    check: '吸管另一端的气流稳定不断；若鼓腮或漏气，说明唇没含严。',
  },
  {
    id: 'R4',
    cat: 'relax',
    lvl: 1,
    min: 2,
    title: '哈欠—叹气',
    why: '打开咽腔、放下喉位，同时把「挤」的空间感还原。',
    steps: [
      '打一个真的哈欠，感受喉咙后部张开',
      '在张开的状态下叹气「哈——」，5 次',
      '保持张开感，说「今天天气，还行」3 遍',
      '对比：不用张开感再说一遍，记住差别',
    ],
    check: '叹气时喉咙没有阻力感；有卡顿就说明在挤。',
  },
  {
    id: 'R5',
    cat: 'relax',
    lvl: 1,
    min: 3,
    title: '哼鸣滑音（hum siren）',
    why: '鼻梁处的震动感是「靠前」最可靠的物理反馈。',
    steps: [
      '闭口哼「嗯——」，注意力放在鼻梁和唇周的麻感',
      '保持麻感，从低滑到高再滑回，5 次',
      '滑到最高点时停 2 秒，确认不挤',
      '开口说「妈妈妈」，试着把麻感带出来',
    ],
    check: '最高点上没有灼烧感、没有变哑。',
  },
  {
    id: 'R6',
    cat: 'relax',
    lvl: 1,
    min: 3,
    title: '肋骨呼吸，戒掉锁骨呼吸',
    why: '锁骨呼吸气量浅，说话后半段必然靠喉部挤压补气。',
    steps: [
      '一手放胸口、一手放肋侧',
      '吸气 4 拍，只让肋侧撑开，胸口不动，5 次',
      '呼气 8 拍发「嘶——」，5 次',
      '用这套呼吸读一段 30 字的文本',
    ],
    check: '胸口的手几乎不动；如果胸口先起，就是锁骨呼吸。',
  },
  {
    id: 'R7',
    cat: 'relax',
    lvl: 2,
    min: 3,
    title: '气泡音滑出',
    why: '找到「最低耗振动点」，是从挤压音回到干净起点的复位键。',
    steps: [
      '发最低的气泡音「啊——」，让珠子一颗颗出来',
      '从气泡音连续滑到正常音高，5 次',
      '每次滑出都在音高上停 1 秒，感受没有挤压的起音',
    ],
    check: '滑出过程连续无断裂、无卡顿的「咔」。',
  },

  {
    id: 'S1',
    cat: 'size',
    lvl: 1,
    min: 4,
    title: '哼鸣前移迁移',
    why: '把鼻梁麻感这个「声道变短」的体感，搬进真实语句。',
    steps: [
      '先哼「嗯——」10 秒找到麻感',
      '保持同一体感，说「你好」「今天」「可以」各 5 遍',
      '说短句「我今天下午有空」，3 遍',
      '录音回听：声音是否比平时更「小」而不是更「高」',
    ],
    check: '是高而不是大：音量不必变大，感受是「位置变了」。',
  },
  {
    id: 'S2',
    cat: 'size',
    lvl: 1,
    min: 4,
    title: '大小对比：大狗 / 小猫',
    why: '用对比建立对声道大小的主动控制，这是共鸣训练的核心动作。',
    steps: [
      '想象对一只大型犬说话：「过来，坐下」，说 3 遍',
      '想象对一只小猫说话：「过来，坐下」，说 3 遍',
      '交替各 3 轮，每轮后停 3 秒记体感',
      '最后用「小猫」的状态读一段 30 字的文本',
    ],
    check: '小猫状态下声音不前挤、不憋气；小猫音不等于娃娃音。',
  },
  {
    id: 'S3',
    cat: 'size',
    lvl: 1,
    min: 4,
    title: '元音前移：/a/ → /æ/',
    why: '中文「啊」张口大、位置靠后，是最典型的男性化元音。',
    steps: [
      '发「啊——」，感受张口与舌位',
      '把口型收小一点、舌尖略前，发成介于「啊/诶」之间的音，10 次',
      '在这个位置上说「大家好」「没关系」各 5 遍',
      '再读短句，检查每个「a」是否都收小了',
    ],
    check: '元音变亮但不变扁，也不能变成「诶」本身。',
  },
  {
    id: 'S4',
    cat: 'size',
    lvl: 2,
    min: 3,
    title: '圆唇抑制',
    why: '圆唇会把声道拉长，/u/ /o/ 是最容易暴露的位置。',
    steps: [
      '对比发「乌」和「衣」，注意唇形差异',
      '把「乌」往「衣」的方向收 30%，发 10 次',
      '读「OK」「不对」「不知道」各 5 遍，唇形全程偏展开',
      '录音对比：是否少了那层「闷」',
    ],
    check: '说 /u/ 时嘴唇不完全收圆、不前撅。',
  },
  {
    id: 'S5',
    cat: 'size',
    lvl: 2,
    min: 4,
    title: '明亮聚焦（twang）',
    why: '在口腔前部加一点聚焦，能让同样的音高听起来更「女」而不更累。',
    steps: [
      '说「nyaa」找鼻咽部的窄亮感，5 次',
      '把这份亮感带进「你」「我」「好」',
      '读一段文本，保持亮感但不要变成鼻音',
      '对着手机录音 30 秒，回听是否有金属感的刺',
    ],
    check: '亮但不刺、不鼻塞；如果像捏着鼻子说话就过了。',
  },
  {
    id: 'S6',
    cat: 'size',
    lvl: 2,
    min: 3,
    title: '舌尖靠前 + 收下颌开度',
    why: '舌根后缩会撑大咽腔，把音色拉回去。',
    steps: [
      '舌尖轻抵下门齿内侧，全程保持',
      '下颌张口幅度收到平时的七成',
      '在这个状态下读「四十四只石狮子」3 遍',
      '读一段 50 字文本，注意每个字都不掉回头位',
    ],
    check: '读长句时舌尖不滑到齿后、下颌不越张越大。',
  },
  {
    id: 'S7',
    cat: 'size',
    lvl: 2,
    min: 3,
    title: '鼻音平衡',
    why: '过度鼻音和完全无鼻音都显得不自然，前者常被误当成女声。',
    steps: [
      '交替说「妈妈妈妈」和「爸爸爸爸」，注意鼻音通道开合',
      '说「买面包」3 遍，鼻音只在 m/n 上出现',
      '读一段文本，检查非鼻音字是否漏了鼻音',
    ],
    check: '鼻音只在鼻音字上；说「八」时鼻子不震。',
  },
  {
    id: 'S8',
    cat: 'size',
    lvl: 3,
    min: 4,
    title: '音色减重（weight）',
    why: '气流量大、冲击感强会让音色变厚；减重是「轻」的来源。',
    steps: [
      '用比平时少三成的气说「你好」「谢谢」各 10 遍',
      '保持小音量但音高不变，读短句 5 遍',
      '做「渐弱渐强」各 3 次，检查音色不变粗',
      '整段朗读，注意句首不要砸下去',
    ],
    check: '音量变小而音色不变闷、不气声化。',
  },
  {
    id: 'S9',
    cat: 'size',
    lvl: 3,
    min: 4,
    title: '整句换挡',
    why: '把单音、单词的控制升级成整句的持续控制，这是真实对话的单位。',
    steps: [
      '选一段 80 字文本，用目标音色读 1 遍并录音',
      '回听，标出「掉回去」的位置（通常是句尾和换气处）',
      '针对这些位置单独练 3 遍',
      '再通读一遍并录音，对比两版',
    ],
    check: '整段里掉回去的点少于 3 个，且不掉在句首。',
  },

  {
    id: 'P1',
    cat: 'pitch',
    lvl: 1,
    min: 3,
    title: '五度滑音（sirens）',
    why: '滑音建立音高控制的连续性，比跳音更安全。',
    steps: [
      '发「ng」或「ng-a」，从舒适低音滑到舒适高音，5 次',
      '只滑到「有点高但不挤」的位置就停',
      '滑音末尾保持 1 秒不抖',
      '录音，看应用里的音高曲线是否平滑',
    ],
    check: '曲线上没有折断或平台；末尾不抖。',
  },
  {
    id: 'P2',
    cat: 'pitch',
    lvl: 1,
    min: 3,
    title: '五声音阶 /a/ /i/',
    why: '音阶建立离散音高的准确性，是习惯音高上移的基础。',
    steps: [
      '用 /a/ 唱 do-re-mi-re-do，3 遍',
      '同样的音阶换 /i/，3 遍',
      '把整条音阶上移 2 个半音再唱 3 遍',
      '唱完后立刻说话，检查说话音高是否跟着上移',
    ],
    check: '每个音都落在音高上，不是滑过去的。',
  },
  {
    id: 'P3',
    cat: 'pitch',
    lvl: 2,
    min: 4,
    title: '习惯音高锚定',
    why: '女声的关键是「默认开口就在那个高度」，不是唱得上去。',
    steps: [
      '先看应用的实时音高条，找 180-200Hz 附近',
      '在这个高度说「我今天」「没问题」各 5 遍',
      '不看屏幕说一段 30 字文本，再回看音高中位数',
      '重复 3 轮，取中位数',
    ],
    check: '三轮中位数差异小于 20Hz，且都在 165Hz 以上。',
  },
  {
    id: 'P4',
    cat: 'pitch',
    lvl: 2,
    min: 4,
    title: '抬音高下限：句尾不下坠',
    why: '句尾掉进胸腔或气泡音，是一耳朵就能听出来的男性标记。',
    steps: [
      '说「我觉得可以」5 遍，注意「以」字是否掉下去',
      '把最后两个字抬 2 个半音重说 5 遍',
      '读一段文本，每个句号前停住，检查音高没掉',
      '录音回听句尾 5 处',
    ],
    check: '句尾没有气泡音、没有突然变粗。',
  },
  {
    id: 'P5',
    cat: 'pitch',
    lvl: 3,
    min: 4,
    title: '高频 + 大音量',
    why: '最难兼得的组合，也是最容易在真实场合穿帮的地方。',
    steps: [
      '用目标音高说「你好」5 遍（正常音量）',
      '保持同一音高，音量加到平时的 1.5 倍，5 遍',
      '喊「等一下」「这边」各 5 遍，音高不许掉',
      '若开始挤，立刻回 R7 气泡音复位',
    ],
    check: '音量上来而音高不掉、喉咙不紧；做不到就降回一档。',
  },
  {
    id: 'P6',
    cat: 'pitch',
    lvl: 1,
    min: 3,
    title: '音域测绘',
    why: '知道自己的边界，才能判断「不舒服」是训练还是损伤。',
    steps: [
      '用滑音找最低可发音高和最高可发音高，各 3 次',
      '记录两个数值到应用里',
      '标记「舒适区」（说话能维持 30 秒的高度段）',
      '本周内每次训练后复核一次',
    ],
    check: '高低两端都无痛；有痛立即停止并记录。',
  },
  {
    id: 'P7',
    cat: 'pitch',
    lvl: 2,
    min: 3,
    title: '回听对照',
    why: '耳朵比喉咙慢半拍，回听是唯一客观的反馈源。',
    steps: [
      '录 A：平时说话 30 秒',
      '录 B：目标音色说话 30 秒',
      '盲听两段（随机播放），判断哪段更接近目标',
      '写下差异点：是大小、高度，还是旋律',
    ],
    check: '能说出至少一个具体差异，而不是「感觉不一样」。',
  },

  {
    id: 'M1',
    cat: 'melody',
    lvl: 1,
    min: 3,
    title: '疑问句夸张化',
    why: '女声的疑问句音高跨度更大；夸张化是重建跨度的最短路径。',
    steps: [
      '说「你去吗？」，把上扬幅度加一倍，5 遍',
      '说「真的吗？」「吃了吗？」各 5 遍',
      '用同样夸张度读 3 个问句',
      '回听，确认上扬发生在字上而不是句末拖音',
    ],
    check: '上扬清晰可辨，但不是假声挑上去的。',
  },
  {
    id: 'M2',
    cat: 'melody',
    lvl: 1,
    min: 3,
    title: '列举语调',
    why: '列举时每个词微升、最后下降，是最容易练的旋律型。',
    steps: [
      '说「苹果、香蕉、橘子」，「苹果」「香蕉」微升',
      '换成「衣服、鞋子、包」，同样处理，5 遍',
      '读一段有三个并列成分的句子',
      '录音确认三个词的起点高度递增',
    ],
    check: '末尾一项明显低于前两项。',
  },
  {
    id: 'M3',
    cat: 'melody',
    lvl: 2,
    min: 4,
    title: '陈述句句尾抬升 2-3 半音',
    why: '中文陈述句习惯性下沉，是最强的男性化韵律标记。',
    steps: [
      '说「我明天有空」，听最后两个字的位置',
      '把「有空」抬 2 个半音重说 5 遍',
      '保持抬升读 5 个陈述句',
      '回听：像不像在「留一点余地」而不是陈述完毕',
    ],
    check: '句尾不下坠，也不上扬成问句。',
  },
  {
    id: 'M4',
    cat: 'melody',
    lvl: 2,
    min: 3,
    title: '重音不靠「砸」',
    why: '用音量砸重音会带回胸腔共鸣和喉部挤压。',
    steps: [
      '说「我 really 不想去」，重音用「音高抬高」实现，5 遍',
      '对比用音量砸的版本，记住差别',
      '读一段文本，所有重音都改成音高抬升',
      '回听确认重音位置没有变粗',
    ],
    check: '重音处音高抬升、音量基本不变。',
  },
  {
    id: 'M5',
    cat: 'melody',
    lvl: 2,
    min: 4,
    title: '跟读女声 30 秒',
    why: '旋律是模仿来的，不是推导出来的。',
    steps: [
      '选一段女声播客或剧集独白 30 秒（语速正常、无背景音）',
      '先听 3 遍，只记旋律形状',
      '跟读：延迟半句跟着说，3 遍',
      '同步跟读 2 遍，录音对比',
    ],
    check: '跟读版的旋律形状与素材一致，允许音色不同。',
  },
  {
    id: 'M6',
    cat: 'melody',
    lvl: 3,
    min: 4,
    title: '情绪三层',
    why: '真实对话里的旋律随情绪变化，单一旋律会显得机械。',
    steps: [
      '同一句「我知道了」，分别说出：高兴、好奇、安慰',
      '每种情绪说 3 遍，录音',
      '回听时盲猜三种情绪是否可辨',
      '挑最不像的那种重练 3 遍',
    ],
    check: '三种情绪在音高跨度和语速上明显不同。',
  },
  {
    id: 'M7',
    cat: 'melody',
    lvl: 2,
    min: 3,
    title: '语速与停顿',
    why: '慌乱时语速加快、换气变浅，音色立刻退回。',
    steps: [
      '读一段 80 字文本，正常语速，标出换气点',
      '以 0.85 倍语速重读，按标记换气',
      '每句之间停 0.5 秒，读 3 遍',
      '回听是否出现「赶」的段落',
    ],
    check: '换气点在句读处，不在句中；无抢气声。',
  },

  {
    id: 'A1',
    cat: 'artic',
    lvl: 1,
    min: 3,
    title: '软起音',
    why: '硬起音（声门先闭再爆开）会让句首变厚、变有攻击性。',
    steps: [
      '对比硬起音「啊！」和软起音「哈啊」',
      '所有元音开头都用一点气流带出，10 次',
      '读「阿姨」「安全」「俄语」各 5 遍',
      '读一段文本，检查句首没有「咔」的爆点',
    ],
    check: '句首是渐入，不是爆开；也没有变成纯气声。',
  },
  {
    id: 'A2',
    cat: 'artic',
    lvl: 2,
    min: 3,
    title: '/s/ 前置明亮',
    why: '/s/ 尖锐靠前的版本是女声咬字的高频线索。',
    steps: [
      '对比发「s——」靠后（像蛇）和靠前（像漏气）',
      '用靠前版本说「四」「三」「四十」各 10 遍',
      '读「四十四只石狮子」3 遍',
      '录音检查 /s/ 是否偏亮不偏闷',
    ],
    check: '/s/ 明亮且不刺耳；不发成 /θ/。',
  },
  {
    id: 'A3',
    cat: 'artic',
    lvl: 2,
    min: 3,
    title: '舌尖前位辅音',
    why: 'd/t/n/l 的舌尖位置决定字的「前」与「后」。',
    steps: [
      '发「d-d-d」，舌尖明确抵上齿背而非齿龈后',
      '「n-n-n」「l-l-l」同样处理',
      '说「你好」「到了」「两年」各 5 遍',
      '读一段文本，注意不含糊',
    ],
    check: '辅音清楚、不吞音，且舌头不后缩。',
  },
  {
    id: 'A4',
    cat: 'artic',
    lvl: 2,
    min: 3,
    title: '去爆破砸感',
    why: 'p/b/t/d 的强爆破会把气流砸出来，带回胸腔共鸣。',
    steps: [
      '说「怕」「爸」「他」「大」，用三成力度，各 10 遍',
      '保持力度读短句 5 遍',
      '对比正常力度与减力度，录音',
      '挑更接近目标的那个作为默认',
    ],
    check: '爆破有但轻；句子不因为减力度而变糊。',
  },
  {
    id: 'A5',
    cat: 'artic',
    lvl: 1,
    min: 3,
    title: '唇形展开',
    why: '唇形是「张口气质」的第一层信号，也直接影响声道长度。',
    steps: [
      '说「你好」：嘴角微展开（不是咧嘴），10 遍',
      '对比圆唇版，记差别',
      '用展开唇形读一段文本',
      '照镜子确认没有夸张的笑脸',
    ],
    check: '唇形展开但不僵硬；不出现「微笑面具」。',
  },
  {
    id: 'A6',
    cat: 'artic',
    lvl: 2,
    min: 3,
    title: '绕口令慢速',
    why: '慢速高精度是形成新肌肉记忆的唯一方式，快读只会回到旧习惯。',
    steps: [
      '选一句绕口令，0.7 倍速读 5 遍',
      '每遍只关注一个要点（舌尖/唇形/软起音）',
      '提速到 0.9 倍读 3 遍',
      '回到正常语速读 2 遍，检查是否保持',
    ],
    check: '提速后要点仍在；掉了就退回 0.7 倍。',
  },

  {
    id: 'C1',
    cat: 'carry',
    lvl: 1,
    min: 5,
    title: '独处自由说话 5 分钟',
    why: '从「读」到「说」是第一次真正换挡，独处是最低风险场景。',
    steps: [
      '开录音，用目标音色自言自语 5 分钟（今天做了什么）',
      '不追求完美，只要求不掉回旧声音超过 10 秒',
      '回听并数「掉回去」的次数',
      '下一轮把这个次数减半',
    ],
    check: '掉回去次数逐周下降；第一周 5 次以内算过关。',
  },
  {
    id: 'C2',
    cat: 'carry',
    lvl: 1,
    min: 5,
    title: '整篇朗读',
    why: '长文本暴露耐力问题：前 30 秒好，后 2 分钟退回。',
    steps: [
      '选 300 字文本，通读并录音',
      '标出音色开始变的位置（通常是 40-60 秒）',
      '在标记处停顿、做一次 R7 复位再继续',
      '第二遍目标：整篇不掉回去',
    ],
    check: '整篇音色一致性；开始变的位置逐周后移。',
  },
  {
    id: 'C3',
    cat: 'carry',
    lvl: 2,
    min: 4,
    title: '跟读与延迟跟读',
    why: '实时跟随外部语流，比自己说更接近对话负荷。',
    steps: [
      '选 1 分钟素材，同步跟读 3 遍',
      '改成延迟半句跟读 3 遍',
      '关掉素材，复述内容 1 分钟',
      '回听三段，比较音色稳定性',
    ],
    check: '三段音色接近，延迟跟读不塌。',
  },
  {
    id: 'C4',
    cat: 'carry',
    lvl: 3,
    min: 5,
    title: '电话或点单',
    why: '没有视觉信息时，声音是唯一信号，负荷最高。',
    steps: [
      '先在家模拟：对着手机免提说点单内容 3 遍',
      '真实场景：打一个客服或点一次单，只说 2 句话',
      '事后立刻回听前一步的模拟录音，记差别',
      '当天写一行记录：哪里紧张、哪里掉回去',
    ],
    check: '能说完不中途改回旧声音；紧张是正常的，不是失败。',
  },
  {
    id: 'C5',
    cat: 'carry',
    lvl: 2,
    min: 5,
    title: '盲听对比',
    why: '唯一能防止「自我感觉良好」的环节。',
    steps: [
      '录 A：本周目标音色 30 秒',
      '找一段本周基线或第一周的旧录音 B',
      '随机顺序盲听，判断哪段更接近目标',
      '写下 3 个具体差异点',
    ],
    check: '判断正确且能说出具体差异；说不出来就再听一遍。',
  },
  {
    id: 'C6',
    cat: 'carry',
    lvl: 3,
    min: 5,
    title: '真实对话 10 分钟',
    why: '对话有来回、打断、情绪，是训练的终点站。',
    steps: [
      '选一个安全的人，提前说好这是在练习',
      '聊 10 分钟，专注前 3 分钟的音色',
      '中途允许回到旧声音，但要主动切回来',
      '事后记录：切回来用了多久',
    ],
    check: '切换回目标音色的时间逐次缩短。',
  },
  {
    id: 'C7',
    cat: 'carry',
    lvl: 3,
    min: 4,
    title: '户外大声 + 高频',
    why: '街上、餐厅需要更大音量，这是最容易崩的场景。',
    steps: [
      '在空旷处用目标音高说 3 句需要「喊」的话',
      '音量加大但音高不掉，各 3 遍',
      '若挤，回气泡音复位再做',
      '记录能维持的最长时间',
    ],
    check: '音量上来音高不掉；做不到就降一档音量。',
  },

  {
    id: 'N1',
    cat: 'nonverb',
    lvl: 1,
    min: 2,
    title: '笑声',
    why: '笑声是独立于语言的发声习惯，会自动退回旧声音。',
    steps: [
      '用「哈哈哈」笑 5 次，注意位置是否靠后',
      '把笑的位置前移、音高抬高，5 次',
      '对着镜子笑 3 次，检查面部不僵硬',
      '录一段自然笑，回听',
    ],
    check: '笑的位置与说话位置一致，不是胸腔的「呵呵」。',
  },
  {
    id: 'N2',
    cat: 'nonverb',
    lvl: 1,
    min: 2,
    title: '清嗓与咳嗽',
    why: '清嗓是声带最大的日常伤害源，也是暴露点。',
    steps: [
      '把「咳」改成「喝水 + 吞咽」或轻声「hm」',
      '练习轻咳 5 次，全部用最小力度',
      '记录今天清嗓冲动出现的次数',
      '有冲动时先吞口水，再决定要不要出声',
    ],
    check: '当天清嗓次数下降；喉咙不干。',
  },
  {
    id: 'N3',
    cat: 'nonverb',
    lvl: 1,
    min: 3,
    title: '应答词',
    why: '「嗯」「嗯哼」「啊？」出现频率极高，是最容易被听到的碎片。',
    steps: [
      '练「嗯」的三种：确认、疑问、敷衍，音高都在目标区',
      '练「嗯哼」上扬版 10 次',
      '在对话中刻意使用 3 次',
      '回听录音（若有）检查',
    ],
    check: '应答词音高不低于说话音高。',
  },
  {
    id: 'N4',
    cat: 'nonverb',
    lvl: 1,
    min: 2,
    title: '叹气与喷嚏',
    why: '反射性发声完全不受控，需要单独建立新习惯。',
    steps: [
      '叹气改成高位「哈——」5 次',
      '打喷嚏时尝试高位「啊嚏」，做不到先不强求',
      '记录一天里反射性发声出现几次',
      '明天目标：至少一次用上新位置',
    ],
    check: '叹气不再沉到胸腔底。',
  },
];

export const EX_BY_ID: Record<string, Exercise> = {};
EX.forEach((e) => {
  EX_BY_ID[e.id] = e;
});

export const PHASES: Phase[] = [
  {
    days: [1, 10],
    name: '第一阶段 · 放松与感知',
    weights: { relax: 4, size: 1.5 },
    goal: '把挤压清掉，建立「位置」的体感',
  },
  {
    days: [11, 35],
    name: '第二阶段 · 共鸣',
    weights: { size: 5, relax: 1.5, artic: 0.5 },
    goal: '声音靠前、变小，这是收益最大的一段',
  },
  {
    days: [36, 57],
    name: '第三阶段 · 音高',
    weights: { pitch: 4.5, size: 1.5, relax: 1 },
    goal: '抬习惯音高和音高下限',
  },
  {
    days: [58, 75],
    name: '第四阶段 · 语调',
    weights: { melody: 4.5, pitch: 1.5, artic: 1.5 },
    goal: '句尾不下坠、旋律有起伏',
  },
  {
    days: [76, 90],
    name: '第五阶段 · 咬字与真实应用',
    weights: { artic: 3, carry: 3.5, melody: 1, size: 0.5 },
    goal: '舌尖前位、少圆唇、软起音；从朗读跟读走向真实说话',
  },
  {
    days: [91, 100],
    name: '第六阶段 · 整合巩固',
    weights: { carry: 4.5, melody: 1.5, size: 1, artic: 1 },
    goal: '说得出、撑得住、稳得住',
  },
];

/** 每轮训练日数：路线以训练日编号 1..100 计 */
export const ROUND_DAYS = 100;

/** 阶段只按训练日编号切分，与日历周无关 */
export function phaseOf(dayIndex: number): Phase {
  for (const phase of PHASES) {
    const d = phase.days;
    if (dayIndex >= d[0] && dayIndex <= d[1]) return phase;
  }
  return PHASES.at(-1)!;
}

/** 难度上限按训练日编号分档：1-20 天 lvl1，21-75 天 lvl2，76 天起 lvl3 */
export function levelCap(dayIndex: number): number {
  if (dayIndex <= 20) return 1;
  if (dayIndex <= 75) return 2;
  return 3;
}

/** 单日时长的唯一口径：没给就用 20，给了就夹到 10..40（0 是「给了」→ 夹到下界 10） */
function normalizeMinutes(v?: number): number {
  return clamp(typeof v === 'number' && Number.isFinite(v) ? v : 20, 10, 40);
}

function clamp(n: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, n));
}

export function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = ('0' + (d.getMonth() + 1)).slice(-2);
  const day = ('0' + d.getDate()).slice(-2);
  return y + '-' + m + '-' + day;
}

export function parseISO(s: string): Date {
  const p = String(s).split('-');
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
}

export function deriveScores(
  self: Partial<Scores>,
  measured?: { f0Median?: number } | null,
): Scores {
  const s = self || {};
  const get = (k: ScoreKey, dflt: number): number => {
    const v = s[k];
    return typeof v === 'number' ? v : dflt;
  };
  const out: Scores = {
    size: clamp(get('size', 50), 0, 100),
    pitch: clamp(get('pitch', 50), 0, 100),
    melody: clamp(get('melody', 50), 0, 100),
    artic: clamp(get('artic', 50), 0, 100),
    comfort: clamp(get('comfort', 60), 0, 100),
  };
  const f0 = measured?.f0Median;
  // 闭区间：恰好 60 或 400 也算有效测量（之前会把边界值静默丢掉）
  if (typeof f0 === 'number' && f0 >= 60 && f0 <= 400) {
    const pitchMeasured = clamp(((f0 - 100) / (250 - 100)) * 100, 0, 100);
    out.pitch = Math.round(0.45 * pitchMeasured + 0.55 * out.pitch);
    out.pitchMeasured = Math.round(pitchMeasured);
    out.f0 = Math.round(f0);
  }
  return out;
}

export function weekWeights(
  phase: Phase,
  scores: Scores,
): Record<CatKey, number> {
  const w = {} as Record<CatKey, number>;
  Object.keys(phase.weights).forEach((k) => {
    w[k as CatKey] = phase.weights[k as CatKey] as number;
  });
  DIMS.forEach((d) => {
    if (!w[d.cat]) w[d.cat] = 0.5;
    const v = scores[d.key];
    if (typeof v !== 'number') return;
    if (v < 45) w[d.cat] += 1.8;
    else if (v < 60) w[d.cat] += 1.0;
    else if (v < 75) w[d.cat] += 0.3;
    else w[d.cat] = Math.max(0.2, w[d.cat] - 0.4);
  });
  if (scores.comfort < 40) {
    w.relax += 1.5;
  }
  return w;
}

function pool(cat: CatKey, cap: number): Exercise[] {
  return EX.filter((e) => e.cat === cat && e.lvl <= cap);
}

function pushItem(
  items: DayItem[],
  used: Record<string, boolean>,
  e: Exercise | undefined,
): boolean {
  if (!e || used[e.id]) return false;
  used[e.id] = true;
  items.push({ id: e.id, min: e.min });
  return true;
}

function totalMinutes(items: DayItem[]): number {
  return items.reduce((a, b) => a + b.min, 0);
}

function pickWarmups(
  cap: number,
  sessionIndex: number,
  target: number,
  items: DayItem[],
  used: Record<string, boolean>,
): void {
  const warmPool = pool('relax', cap);
  if (warmPool.length) {
    pushItem(items, used, warmPool[sessionIndex % warmPool.length]);
  }
  if (
    warmPool.length > 2 &&
    totalMinutes(items) + warmPool[0].min + 2 <= target
  ) {
    pushItem(items, used, warmPool[(sessionIndex * 3 + 1) % warmPool.length]);
  }
}

function pickBestCat(
  cats: CatKey[],
  weights: Record<CatKey, number>,
  catPools: Record<CatKey, Exercise[]>,
  usedCount: Record<CatKey, number>,
): CatKey | null {
  let best: CatKey | null = null;
  let bestScore = -1;
  for (const c of cats) {
    if (!catPools[c].length) continue;
    const u = usedCount[c] || 0;
    const sc = weights[c] / (1 + u * 1.4);
    if (sc > bestScore) {
      bestScore = sc;
      best = c;
    }
  }
  return best;
}

function pickFromCat(
  cat: CatKey,
  catPools: Record<CatKey, Exercise[]>,
  cursor: Record<CatKey, number>,
  used: Record<string, boolean>,
): Exercise | null {
  const p = catPools[cat];
  for (let i = 0; i < p.length; i++) {
    const cand = p[(cursor[cat] + i) % p.length];
    if (!used[cand.id]) {
      cursor[cat] = (cursor[cat] + i + 1) % p.length;
      return cand;
    }
  }
  return null;
}

function pickBonus(
  dayIndex: number,
  cap: number,
  sessionIndex: number,
  target: number,
  items: DayItem[],
  used: Record<string, boolean>,
): void {
  const cat: CatKey = dayIndex >= 11 ? 'carry' : 'nonverb';
  const cp = pool(cat, cap);
  const cand = cp[sessionIndex % Math.max(1, cp.length)];
  if (cand && totalMinutes(items) + cand.min <= target + 3) {
    pushItem(items, used, cand);
  }
}

/** 按训练日编号生成当天的练习组合（唯一入口：初排与每次复评后的下一天都走它） */
export function buildDayItems(
  sessionIndex: number,
  dayIndex: number,
  minutes: number,
  scores: Scores,
): DayItem[] {
  const cap = levelCap(dayIndex);
  const phase = phaseOf(dayIndex);
  const weights = weekWeights(phase, scores);
  const target = normalizeMinutes(minutes);
  const items: DayItem[] = [];
  const used: Record<string, boolean> = {};

  pickWarmups(cap, sessionIndex, target, items, used);

  const cats = Object.keys(weights).filter(
    (c) => c !== 'carry' && c !== 'nonverb',
  ) as CatKey[];
  const catPools = {} as Record<CatKey, Exercise[]>;
  const cursor = {} as Record<CatKey, number>;
  cats.forEach((c) => {
    catPools[c] = pool(c, cap);
    cursor[c] = sessionIndex % Math.max(1, catPools[c].length);
  });

  const usedCount = {} as Record<CatKey, number>;
  let guard = 0;
  const budget = target - (dayIndex >= 36 ? 5 : 2);
  while (totalMinutes(items) < budget && guard++ < 40) {
    const bestCat = pickBestCat(cats, weights, catPools, usedCount);
    if (!bestCat) break;
    const picked = pickFromCat(bestCat, catPools, cursor, used);
    if (!picked) {
      weights[bestCat] = 0.01;
      continue;
    }
    if (totalMinutes(items) + picked.min > target) {
      weights[bestCat] = 0.01;
      continue;
    }
    pushItem(items, used, picked);
    usedCount[bestCat] = (usedCount[bestCat] || 0) + 1;
  }

  pickBonus(dayIndex, cap, sessionIndex, target, items, used);
  return items;
}

/** 每周允许休息（未完成）的天数：1..6（每周至少休 1 天），非法或缺失回落到默认 2 天 */
export function normalizeRestDays(v?: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 2;
  return Math.max(1, Math.min(6, Math.round(v)));
}

/** 日历周分组键：本轮开始所在的自然周为 1，此后每个周一 +1 */
export function calendarWeek(startDate: string, date: string): number {
  const monday = (iso: string): Date => {
    const d = parseISO(iso);
    const shift = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - shift);
    d.setHours(0, 0, 0, 0);
    return d;
  };
  const a = monday(startDate).getTime();
  const b = monday(date).getTime();
  return Math.floor((b - a) / (7 * 86400000)) + 1;
}

/**
 * 下一天日期：紧接完成日之后的那个日历日；若提交得更晚（例如跨天才提交复评），
 * 也不把下一天排在今天或过去，取两者较晚者。
 */
export function nextDayDate(
  prevDate: string | null,
  submitISO: string,
): string {
  const submitted = parseISO(submitISO);
  submitted.setDate(submitted.getDate() + 1);
  if (!prevDate) return toISO(submitted);
  const prev = parseISO(prevDate);
  prev.setDate(prev.getDate() + 1);
  const afterPrev = toISO(prev);
  const afterSubmit = toISO(submitted);
  return afterPrev > afterSubmit ? afterPrev : afterSubmit;
}

export const DEFAULT_SCORES: Scores = {
  size: 50,
  pitch: 50,
  melody: 50,
  artic: 50,
  comfort: 60,
};

/** 建一条新轮路线：只排第 1 个训练日（滚动推进，不预排后面的日子） */
export function buildPlan(opts: {
  startDate?: string;
  restDays?: number;
  minutes?: number;
  scores?: Scores;
  round?: number;
}): Plan {
  const o = opts || {};
  const startDate = tISO(o.startDate);
  const restDays = normalizeRestDays(o.restDays);
  const minutes = normalizeMinutes(o.minutes);
  const scores: Scores = o.scores || { ...DEFAULT_SCORES };
  // 提交基线当天就开始第 1 天：不再等某个「训练日」
  const day: PlanDay = {
    date: startDate,
    dayIndex: 1,
    items: buildDayItems(0, 1, minutes, scores),
  };
  return {
    round: o.round && o.round > 0 ? o.round : 1,
    generatedAt: Date.now(),
    minutes,
    restDays,
    startDate,
    scores,
    weeks: [{ week: 1, days: [day] }],
    missed: [],
    practiced: [],
  };
}

/** 轮 → 周 → 天里的全部训练日（按周序、日期升序摊平）；只读用途 */
export function allDays(plan: Plan | null): PlanDay[] {
  if (!plan?.weeks) return [];
  return plan.weeks.flatMap((w) => w.days);
}

/** 把一天挂到它所属的周：已有该周就追加，没有就新建；周与周内都保持升序 */
function addDayToPlan(plan: Plan, day: PlanDay): void {
  const week = calendarWeek(plan.startDate, day.date);
  let entry = plan.weeks.find((w) => w.week === week);
  if (!entry) {
    entry = { week, days: [] };
    plan.weeks.push(entry);
    plan.weeks.sort((a, b) => a.week - b.week);
  }
  entry.days.push(day);
  entry.days.sort((a, b) => a.date.localeCompare(b.date));
}

function tISO(v?: string): string {
  if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  return toISO(new Date());
}

/** 当前待完成的那一天：最后一条尚未锁定的计划日；全锁定时为 null（本轮已完成） */
export function pendingDay(plan: Plan | null): PlanDay | null {
  const days = allDays(plan);
  for (let i = days.length - 1; i >= 0; i -= 1) {
    if (!days[i].locked) return days[i];
  }
  return null;
}

/** 某天的练习项是否全部勾完 */
export function isDayDone(day: PlanDay, checkin: Checkin | undefined): boolean {
  if (!day.items.length) return false;
  const done = checkin?.done ?? [];
  return day.items.every((it) => done.includes(it.id));
}

export function findDay(plan: Plan | null, dateISO: string): PlanDay | null {
  return allDays(plan).find((d) => d.date === dateISO) ?? null;
}

export function findDayByIndex(
  plan: Plan | null,
  dayIndex: number,
): PlanDay | null {
  return allDays(plan).find((d) => d.dayIndex === dayIndex) ?? null;
}

/**
 * 完成并复评：把当前待完成日定格为历史，再用最新分数排下一天。
 * 第 100 天完成时不再生成新的一天，只写 finishedAt。
 */
export function completeDay(
  plan: Plan,
  scores: Scores,
  submitISO: string,
): Plan {
  const cur = pendingDay(plan);
  if (!cur) return plan;
  cur.locked = true;
  const done = new Set(plan.practiced ?? []);
  done.add(submitISO);
  plan.practiced = [...done].sort((a, b) => a.localeCompare(b));
  const nextIndex = cur.dayIndex + 1;
  if (nextIndex > ROUND_DAYS) {
    plan.finishedAt = Date.now();
  } else {
    const date = nextDayDate(cur.date, submitISO);
    addDayToPlan(plan, {
      date,
      dayIndex: nextIndex,
      items: buildDayItems(nextIndex - 1, nextIndex, plan.minutes, scores),
    });
  }
  plan.scores = scores;
  plan.replannedAt = Date.now();
  return plan;
}

/** 重新生成当前待完成日的练习（同一天再次复评 / 改时长时用；历史与已锁定日不动） */
export function refreshPendingDay(
  plan: Plan,
  scores: Scores,
  minutes?: number,
): Plan {
  const cur = pendingDay(plan);
  if (!cur) return plan;
  const mins = normalizeMinutes(minutes ?? plan.minutes);
  cur.items = buildDayItems(cur.dayIndex - 1, cur.dayIndex, mins, scores);
  if (minutes !== undefined) plan.minutes = mins;
  plan.scores = scores;
  plan.replannedAt = Date.now();
  return plan;
}

/** 把落在今天之前的未完成日结算进 plan.missed（只增不减、同一日只记一次） */
/** ``date`` 这天是否按计划把当天（或顺延中的待完成日）的练习项全部勾完 */
/** 实际把当天（或顺延中的待完成日）练习全部勾完的日期集合；休息日加练也算 */
export function practicedDates(
  plan: Plan | null,
  checkins: Record<string, Checkin>,
): Set<string> {
  const out = new Set<string>(plan?.practiced ?? []);
  if (!plan) return out;
  const pending = pendingDay(plan);
  const days = allDays(plan);
  for (const [iso, ck] of Object.entries(checkins)) {
    const day = days.find((d) => d.date === iso);
    const active = day ?? (pending && pending.date <= iso ? pending : null);
    if (active && isDayDone(active, ck)) out.add(iso);
  }
  return out;
}

/** 截至 iso（含）连续把当天练习勾完的日历天数 */
export function consecutivePracticedDays(
  practiced: Set<string>,
  iso: string,
): number {
  let n = 0;
  const cursor = parseISO(iso);
  for (let i = 0; i < 400; i += 1) {
    if (!practiced.has(toISO(cursor))) break;
    n += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return n;
}

/** 连续练习已满 6 天时，iso 这天必须休息（明天再来），不再安排练习 */
export function forcedRestOnDate(practiced: Set<string>, iso: string): boolean {
  const prev = parseISO(iso);
  prev.setDate(prev.getDate() - 1);
  return consecutivePracticedDays(practiced, toISO(prev)) >= 6;
}

/** 下一个周一（严格晚于今天所在的本周）：设置改动从这天起生效 */
export function nextMonday(iso: string): string {
  const d = parseISO(iso);
  const delta = (1 - d.getDay() + 7) % 7 || 7;
  d.setDate(d.getDate() + delta);
  return toISO(d);
}

/**
 * 到生效日后把待生效设置换进 plan（休息天数、每次时长）。返回是否发生了切换。
 * 调用方负责清掉 profile 上的 pending 字段。
 */
export function applyPendingSettings(
  plan: Plan,
  profile: Profile,
  iso: string,
): boolean {
  if (!profile.pendingFrom || iso < profile.pendingFrom) return false;
  if (typeof profile.pendingRestDays === 'number') {
    plan.restDays = normalizeRestDays(profile.pendingRestDays);
  }
  if (typeof profile.pendingMinutes === 'number') {
    plan.minutes = normalizeMinutes(profile.pendingMinutes);
  }
  return true;
}

export function settleMissed(
  plan: Plan,
  checkins: Record<string, Checkin>,
  todayISO: string,
): { plan: Plan; failed: boolean } {
  const missed = new Set(plan.missed ?? []);
  const practiced = practicedDates(plan, checkins);
  const days = allDays(plan);
  const unlocked = days.filter((d) => !d.locked);
  const pending = unlocked.at(-1) ?? null;
  const yesterday = addDays(todayISO, -1);
  for (const day of days) {
    if (day.date >= todayISO) continue;
    settleDay(day, day === pending, plan, practiced, missed, yesterday);
  }
  plan.missed = [...missed].sort((a, b) => a.localeCompare(b));
  return { plan, failed: overAllowance(plan) };
}

/** 结算单个已到期（date < today）的训练日：计入 missed 集合 */
function settleDay(
  day: PlanDay,
  isPending: boolean,
  plan: Plan,
  practiced: Set<string>,
  missed: Set<string>,
  yesterday: string,
): void {
  if (day.locked) {
    // 已锁定的历史日只按它自己的到期日结算（本轮完成后不再追责）
    if (!plan.finishedAt && !practiced.has(day.date)) missed.add(day.date);
    return;
  }
  if (!isPending) {
    if (!practiced.has(day.date)) missed.add(day.date);
    return;
  }
  // 待完成日会顺延到做完：原定日到昨天，每一天都是一次补课机会，
  // 没勾完的那天记一次未完成；连续练满 6 天后的强制休息日不算有课。
  const cursor = parseISO(day.date);
  while (toISO(cursor) <= yesterday) {
    const iso = toISO(cursor);
    if (!practiced.has(iso) && !forcedRestOnDate(practiced, iso)) {
      missed.add(iso);
    }
    cursor.setDate(cursor.getDate() + 1);
  }
}

/** 任一自然周未完成天数超过允许休息天数即本轮失败 */
function overAllowance(plan: Plan): boolean {
  const threshold = normalizeRestDays(plan.restDays) + 1;
  const perWeek = new Map<number, number>();
  for (const date of plan.missed ?? []) {
    if (date < plan.startDate) continue;
    const wk = calendarWeek(plan.startDate, date);
    perWeek.set(wk, (perWeek.get(wk) ?? 0) + 1);
  }
  for (const n of perWeek.values()) {
    if (n >= threshold) return true;
  }
  return false;
}

function addDays(iso: string, delta: number): string {
  const d = parseISO(iso);
  d.setDate(d.getDate() + delta);
  return toISO(d);
}

/** 录音归属：轮目录 Rxx → 周目录 Wxx（本轮的日历周），文件名带 Dxxx 训练日编号 */
export function recordingMeta(
  plan: Plan | null,
  date: string,
  dayIndex: number,
): { round: string; week: string; tag: string } {
  const startDate = plan?.startDate ?? date;
  const w = plan ? calendarWeek(startDate, date) : 1;
  const round = plan?.round ?? 1;
  return {
    round: 'R' + ('0' + round).slice(-2),
    week: 'W' + ('0' + w).slice(-2),
    tag: 'D' + ('00' + dayIndex).slice(-3),
  };
}

export const BASELINE_SCRIPT: { title: string; lines: string[] } = {
  title: '基线录音文本（每次复评都用同一段）',
  lines: [
    '一、朗读：北风与太阳有一次在争论谁的本事大。它们决定，谁能先让路上的行人把外套脱下来，就算谁赢。北风用力地吹，行人反而把外套裹得更紧了；太阳暖暖地晒着，行人很快就自己把外套脱掉了。',
    '二、数数：一、二、三、四、五、六、七、八、九、十、十一、十二、十三、十四、十五、十六、十七、十八、十九、二十。',
    '三、长音：分别持续发 a、i、u 各 5 秒。',
    '四、自由说话：用平常的方式讲一分钟你今天做了什么。',
  ],
};

export const SAFETY: string[] = [
  '疼、灼烧感、说话半小时就哑、音域变窄、频繁清嗓 —— 立刻停 2-3 天，不要「练过去」。',
  '嘶哑超过两周，去耳鼻喉科嗓音专病门诊，别自己判断。',
  '不要用悄悄话练习：耳语对声带的摩擦比正常说话更大。',
  '感冒、咽炎、反酸、过敏期间不做音高和音量训练，只做放松与呼吸。',
  '每次训练前后各喝 200ml 温水；训练中不喝冰水、不抽烟、不喝浓咖啡。',
  '一次训练里如果某个练习做 3 遍都不舒服，跳过它，写在备注里，别硬做满。',
];
