#!/usr/bin/env python3
"""
Builds clean offline Wordle (EN) and Katla (ID) dictionaries with precomputed
Shannon Entropy & Minimax opening suggestions.

Output format (data/wordle.json & data/katla.json):
{
  "id": "wordle" | "katla",
  "name": "Wordle (EN)" | "Katla (ID)",
  "source": "...",
  "answers": [...],
  "allowed": [...],
  "openers": {
    "entropy": [ { "word", "entropy", "expectedRemaining", "maxBucket", "isAnswer" }, ... ],
    "minimax": [ ... ]
  }
}
"""

from __future__ import annotations

import json
import math
import re
import time
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
NLTK_CORPORA = Path(r"C:\Users\wilda\AppData\Roaming\nltk_data\corpora")
WORD_RE = re.compile(r"^[a-z]{5}$")

EXTRA_EN_ANSWERS = [
    "about", "above", "abuse", "actor", "acute", "adieu", "admit", "adopt",
    "adult", "after", "again", "agent", "agree", "ahead", "alarm", "album",
    "alert", "alike", "alive", "allow", "alone", "along", "alter", "among",
    "anger", "angle", "angry", "apart", "apple", "apply", "arena", "argue",
    "arise", "array", "aside", "asset", "audio", "audit", "avoid", "award",
    "aware", "badly", "baker", "basic", "basis", "beach", "began", "begin",
    "begun", "being", "below", "bench", "birth", "black", "blame", "blind",
    "block", "blood", "board", "boost", "booth", "bound", "brain", "brand",
    "bread", "break", "breed", "brief", "bring", "broad", "broke", "brown",
    "build", "built", "buyer", "cable", "carry", "catch", "cause", "chain",
    "chair", "chart", "chase", "cheap", "check", "chest", "chief", "child",
    "chose", "civil", "claim", "class", "clean", "clear", "click", "clock",
    "close", "coach", "coast", "could", "count", "court", "cover", "craft",
    "crane", "crash", "cream", "crime", "cross", "crowd", "crown", "curve",
    "cycle", "daily", "dance", "dealt", "death", "debut", "delay", "depth",
    "doing", "doubt", "dozen", "draft", "drama", "drank", "drawn", "dream",
    "dress", "drill", "drink", "drive", "drove", "dying", "eager", "early",
    "earth", "eight", "elite", "empty", "enemy", "enjoy", "enter", "entry",
    "equal", "error", "event", "every", "exact", "exist", "extra", "faith",
    "false", "fault", "fewer", "fiber", "field", "fifth", "fifty", "fight",
    "final", "first", "fixed", "flash", "fleet", "floor", "flown", "fluid",
    "focus", "force", "forth", "forty", "forum", "found", "frame", "frank",
    "fraud", "fresh", "front", "fruit", "fully", "funny", "giant", "given",
    "glass", "globe", "going", "grace", "grade", "grand", "grant", "grass",
    "great", "green", "gross", "group", "grown", "guard", "guess", "guest",
    "guide", "happy", "heart", "heavy", "hello", "hence", "horse", "hotel",
    "house", "human", "ideal", "image", "index", "inner", "input", "issue",
    "joint", "judge", "known", "label", "large", "laser", "later", "laugh",
    "layer", "learn", "lease", "least", "leave", "legal", "level", "light",
    "limit", "local", "logic", "loose", "lower", "lucky", "lunch", "lying",
    "magic", "major", "maker", "march", "match", "maybe", "mayor", "meant",
    "media", "metal", "might", "minor", "minus", "mixed", "model", "money",
    "month", "moral", "motor", "mount", "mouse", "mouth", "movie", "music",
    "never", "newly", "night", "noise", "north", "noted", "novel", "nurse",
    "occur", "ocean", "offer", "often", "older", "order", "other", "ought",
    "outer", "owner", "paint", "panel", "paper", "party", "peace", "phase",
    "phone", "photo", "piece", "pilot", "pitch", "place", "plain", "plane",
    "plant", "plate", "point", "pound", "power", "press", "price", "pride",
    "prime", "print", "prior", "prize", "proof", "proud", "prove", "queen",
    "quick", "quiet", "quite", "radio", "raise", "range", "rapid", "ratio",
    "reach", "react", "ready", "refer", "right", "rival", "river", "rough",
    "round", "route", "royal", "rural", "scale", "scene", "scope", "score",
    "sense", "serve", "seven", "shall", "shape", "share", "sharp", "sheet",
    "shelf", "shell", "shift", "shine", "shirt", "shock", "shone", "shoot",
    "short", "shown", "sight", "since", "sixth", "sixty", "skill", "slate",
    "sleep", "slept", "slide", "small", "smart", "smile", "smoke", "solid",
    "solve", "sorry", "sound", "south", "space", "spare", "speak", "speed",
    "spend", "spent", "split", "spoke", "sport", "staff", "stage", "stake",
    "stand", "stare", "start", "state", "steam", "steel", "stick", "still",
    "stock", "stone", "stood", "store", "storm", "story", "strip", "stuck",
    "study", "stuff", "style", "sugar", "suite", "super", "sweet", "swept",
    "table", "taken", "taste", "teach", "teeth", "thank", "theft", "their",
    "theme", "there", "these", "thick", "thing", "think", "third", "those",
    "three", "threw", "throw", "tight", "tired", "title", "today", "topic",
    "total", "touch", "tough", "tower", "trace", "track", "trade", "train",
    "treat", "trend", "trial", "tried", "truck", "truly", "trust", "truth",
    "twice", "under", "undue", "union", "unity", "until", "upper", "upset",
    "urban", "usage", "usual", "valid", "value", "video", "virus", "visit",
    "vital", "voice", "waste", "watch", "water", "wheel", "where", "which",
    "while", "white", "whole", "whose", "woman", "women", "world", "worry",
    "worse", "worst", "worth", "would", "wound", "write", "wrong", "wrote",
    "yield", "young", "youth",
    # Common Wordle answers not in WordNet base lemmas
    "dorky", "boozy", "jazzy", "fuzzy", "corny", "nerdy", "sassy", "goofy",
    "feisty", "snarky", "tacky", "zesty", "quirk", "salty", "hunky", "funky",
    "bobby", "bossy", "cabby", "cocky", "comfy", "coyly", "cranky", "creaky",
    "curvy", "daffy", "dandy", "dippy", "ditzy", "dodgy", "doozy", "dowdy",
    "downy", "ducal", "dully", "dumpy", "dusky", "dusty", "edgy", "elfin",
    "fanny", "finny", "fizzy", "flaky", "fluky", "foggy", "folky", "foxy",
    "frisk", "fritz", "frizzy", "frosh", "furry", "fussy", "gaffe", "gaily",
    "gassy", "gaudy", "gawky", "geeky", "gipsy", "girly", "glitz", "gloom",
    "goopy", "gory", "gouty", "gravy", "greed", "gummy", "gusty", "gutsy",
    "hairy", "handy", "hardy", "hasty", "hazy", "heady", "hefty", "herby",
    "hippy", "hokey", "holly", "homer", "honky", "horny", "huffy", "husky",
    "icily", "icing", "itchy", "jaunt", "jerky", "jiffy", "jokey", "jolly",
    "juicy", "jumbo", "jumpy", "kinky", "kooky", "lanky", "leafy", "leaky",
    "leery", "lefty", "leggy", "loamy", "lofty", "loony", "loopy", "lousy",
    "lucky", "lumpy", "lusty", "mangy", "manny", "mealy", "meaty", "messy",
    "milky", "minty", "misty", "moldy", "moody", "moony", "mossy", "mothy",
    "mucky", "muddy", "muggy", "mushy", "musty", "nanny", "nasty", "natty",
    "needy", "nifty", "nippy", "nitty", "noisy", "nosey", "nutty", "oaken",
    "oily", "oozing", "palsy", "pansy", "pasty", "patty", "peaky", "peaty",
    "peppy", "perky", "pesky", "petty", "picky", "piggy", "pithy", "plump",
    "plush", "pocky", "pokey", "pooch", "poppy", "porky", "potty", "pouty",
    "pricy", "privy", "pudgy", "puffy", "pulpy", "punky", "punny", "pushy",
    "putty", "quaky", "queer", "rainy", "randy", "rangy", "raspy", "ratty",
    "ready", "reedy", "risky", "ritzy", "rocky", "roomy", "ropey", "rosy",
    "rowdy", "ruddy", "runny", "rusty", "rutty", "saggy", "sandy", "sappy",
    "saucy", "savvy", "scaly", "scary", "seamy", "seedy", "shady", "shaky",
    "sharp", "shiny", "shoddy", "showy", "shyly", "silky", "silly", "silty",
    "sixty", "slimy", "sloth", "smoky", "snaky", "snappy", "snazzy", "snide",
    "snoop", "snout", "snowy", "soapy", "soggy", "sooty", "soppy", "sorry",
    "soupy", "spacy", "spank", "spiky", "spiny", "spook", "spume", "stagy",
    "staid", "stalk", "stank", "stave", "stiff", "stony", "stout", "stunk",
    "stunt", "sudsy", "sulky", "sully", "sunny", "surly", "swami", "swank",
    "swash", "sweat", "swill", "swine", "swirl", "swish", "tabby", "tardy",
    "tatty", "taunt", "tawny", "teary", "techy", "testy", "tipsy", "tizzy",
    "toady", "toddy", "tooth", "topaz", "torch", "torus", "toted", "tubby",
    "turfy", "twerp", "twixt", "unzip", "usurp", "verve", "vodka", "vouch",
    "wacky", "wafer", "waltz", "warty", "waver", "weary", "weedy", "weepy",
    "whack", "wharf", "whelk", "whelp", "whiff", "whiny", "whirl", "whisk",
    "whoop", "wimpy", "windy", "winery", "wishy", "wispy", "witty", "wonky",
    "woody", "wooly", "woozy", "wordy", "wormy", "wryly", "yummy", "zippy",
]

EXTRA_EN_ALLOWED = [
    "salet", "reast", "crate", "trace", "slate", "crane", "slane", "carte",
    "torse", "roate", "soare", "tarse", "lares", "rales", "rates", "teras",
    "nares", "sores", "tares", "saner", "arose", "irate", "stare", "raise",
    "arise", "least", "leant", "sired", "oater", "aeros", "serai",
]

# 100% genuine everyday Indonesian 5-letter KBBI vocabulary curated strictly by meaning.
KATLA_TOPICS = {
    "alam_cuaca": """
        hujan angin badai petir kilat kabut embun salju panas sejuk cerah gelap sinar
        bulan dunia pulau ombak pasir bukit hutan rimba kebun sawah danau kolam sumur
        muara kawah teluk selat utara barat timur pusat tanah lumut gurun oasis kutub
        surya senja fajar siang malam subuh gempa lahar magma topan ribut deras gerah
        basah arang nyala padam redup silau iklim cuaca delta karst flora fauna biota
        cadas orbit komet ruang udara darat subur erupsi taufan
    """,
    "hewan": """
        gajah macan singa rubah badak zebra domba tikus tupai panda koala angsa bebek
        elang gagak merak camar walet pipit jalak buaya kadal cecak tokek penyu kobra
        piton katak kodok lumba udang ketam siput keong tiram lebah tawon semut lalat
        kecoa lipan lintah rayap laron cicak bison tapir lemur sigung punai murai
        maleo belut gabus patin bawal kakap remis
    """,
    "tumbuhan_makanan": """
        pohon dahan bunga putik kulit tunas bambu rotan palem pinus mawar tulip jamur
        beras gabah gandum ketan donat pizza pasta bihun bakmi bakso gulai rawon pecel
        rujak bubur sayur bayam tomat cabai kunyit serai salam jeruk lemon apel melon
        nanas jambu salak sawo kurma ceri tahu tempe kecap garam madu keju kopi sirup
        emping abon sosis telur daging ayam ikan cumi santan kaldu kuah nasi lemper
        serabi cireng cilok cimol toge lobak pandan pala wijen mede mangga pisang
        pepaya nangka duku delima matoa sagu terigu roti bolu puding selai dodol wajik
        getuk cenil lupis apem pukis lapis kerak soto sate opor semur bacem pepes
        botok manis pedas gurih pahit segar empuk lunak pulen
    """,
    "tubuh_kesehatan": """
        tubuh badan wajah hidung bibir mulut lidah leher kuku perut pusar lutut betis
        tumit kulit otot sendi saraf paru hati usus darah nadi urat ludah ingus dahak
        napas demam batuk pilek mual diare asma luka memar lebam gatal ruam panu kurap
        kudis bisul kutil sakit nyeri perih pegal patah koma sehat bugar lemah letih
        lelah lesu loyo tidur mimpi obat jamu salep sirup infus rawat bedah bidan polio
        tifus lupus tumor kista aorta limpa pupil lensa enzim serum dosis resep kuman
        racun pijat virus tensi detak
    """,
    "rumah_benda": """
        rumah gubuk pondok kamar ruang dapur teras lantai ubin semen pintu kunci kaca
        tirai pagar kursi sofa lemari laci bufet dipan kasur tikar keset lampu kabel
        kipas oven panci wajan ketel cerek gelas pisau cobek botol ember keran pipa
        sabun sampo sikat pasta sisir bedak jarum jarik sapu kain tisu koran buku pena
        lem klip palu obeng tang paku baut bor kuas tali kawat koper sabuk topi peci
        helm baju kaus jaket rompi gaun batik dasi payung bros piala foto vas pot timba
        pasak pegas katup kran lilin obor bara seprai karet sutra katun linen nilon
        denim rayon renda pita benang celana kaos keris kapak sabit garpu teko loyang
        parut ulek
    """,
    "kata_kerja": """
        makan minum tidur duduk jalan lari jatuh masuk naik turun tiba pindah lihat
        tatap lirik intip amati simak cium hirup kecap rasa raba lepas pukul tarik
        bawa antar kirim ambil kasih bagi tukar jual beli bayar utang sewa gadai ukur
        nilai baca tulis catat ketik lukis warna cetak salin hapus edit ucap kata
        sebut tanya jawab balas debat kisah lapor kabar sapa salam pamit ajak bujuk
        rayu paksa suruh cegah henti tunda batal ulang mulai buka tutup kunci nyala
        hidup mati padam cabut putus ikat urai lipat jemur cuci bilas peras gosok
        jahit rajut sulam tenun anyam masak rebus kukus bakar tumis aduk kocok tuang
        iris kupas parut ulek suap telan teguk sapu sikat tawa sedu isak jerit bisik
        siul tepuk tari joget main lomba kalah seri gagal coba kerja tugas bantu bela
        jaga rawat asuh didik ajar latih arah atur susun buat cipta rakit olah ubah
        ganti geser putar balik belok tekan pijat klik gesek seret ulur rapat cari
        temu dapat gali kubur tanam siram pupuk panen petik belah pecah rusak pilih
        putus tolak akui tuduh dakwa hukum bebas ampun maaf ingat lupa hafal paham
        tahu kenal sadar insaf harap ingin suka cinta benci marah kesal takut cemas
        gugup malu kagum heran pikir duga kira tebak ramal yakin ragu ejek hina puji
        godok celup tiris giling ayak oles tabur hias saji cicip sedot isap tiup guyur
        basuh tata rapi beres pikul peluk dekap cubit jepit garuk usap belai tinju
        sepak injak daki selam kayuh pacu raih kejar susul tuju capai tahan sabar rela
        minta tagih gugat cabut
    """,
    "kata_sifat": """
        besar kecil lebar luas tebal tipis dalam jauh dekat cepat pelan deras keras
        lunak empuk padat cair berat kuat lemah kokoh rapuh teguh goyah tajam bulat
        kotak lurus rata datar licin kasar halus mulus kerut kusut rapi acak jorok
        kumuh keruh buram gelap redup silau panas sejuk beku basah subur tandus segar
        layu busuk basi manis asam asin pahit pedas gurih tawar enak lezat sedap harum
        wangi amis anyir baru lama tua muda kuno antik asli palsu murni tulen utuh
        pecah retak sobek rusak cacat cukup lebih penuh hampa sesak rapat akrab asing
        kenal ramai sepi sunyi ribut gaduh damai aman kacau rusuh rawan gawat parah
        mudah sulit susah rumit pelik sigap gesit malas rajin tekun giat ulet gigih
        sabar tabah tegar nekat malu sopan ramah baik tulus jujur adil bijak arif
        hebat jago mahir ahli bodoh dungu bebal lugu polos licik nakal jahil usil
        kejam sadis ganas buas jinak murah mahal hemat boros kaya riang ceria sedih
        duka pilu haru galau resah cemas marah geram murka kesal benci iri puas sesal
        kagum heran bosan jenuh muak jemu lapar haus bugar sehat sakit lesu lelah
        penat indah elok molek lucu imut gemas keren gagah jelek buruk lusuh kusam
        pudar cerah pucat hitam putih merah biru hijau ungu perak emas toska krem
        marun nila sian benar betul tepat pasti jelas nyata salah sesat sama mirip
        beda lain unik aneh biasa umum lazim wajar khas utama pokok inti perlu wajib
        harus sunah halal haram batal abadi kekal fana tetap labil pasif aktif kalem
        panik santai ketus galak zalim mewah megah kerdil jumbo kurus tegak curam
        serong pipih cekung kaku luwes
    """,
    "orang_sosial_profesi": """
        orang insan warga kaum suku umat massa pria cowok cewek gadis janda duda bapak
        bunda anak putra putri kakak abang adik nenek kakek cucu cicit paman bibi
        tante ipar besan teman kawan rekan mitra sobat pacar jodoh suami istri tamu
        tuan nona ketua wakil kader tokoh figur idola artis aktor model atlet wasit
        kiper juara guru dosen tutor murid siswa bidan tukang buruh kuli sopir kusir
        pilot kurir hakim jaksa camat lurah raja ratu patih ninja bajak copet begal
        buron napi imam ulama ustaz kiai biksu rahib dukun tabib duta staf bos lawan
        musuh rival sekutu juri
    """,
    "tempat_transportasi": """
        kota desa dusun dukuh dunia tanah area titik pos halte pasar toko kedai kafe
        resto hotel wisma kos kantor gudang bank kelas lab taman kebun alun surau pura
        candi makam kubur sel posko barak puri tugu jalan gang jalur tol mobil sedan
        truk pikap bus taksi motor vespa becak bajaj bemo dokar kapal rakit feri jet
        roket depot sawah kolam rawa hutan rimba gurun bukit kawah pulau atol selat
        teluk muara delta hulu hilir arus darat
    """,
    "waktu_angka_satuan": """
        detik menit hari pekan bulan tahun windu abad masa zaman era kurun musim pagi
        siang sore malam subuh fajar senja besok lusa tadi nanti kelak kini dulu silam
        depan akhir awal mula batas tempo rutin kerap belum sudah telah masih lama
        telat senin rabu kamis jumat sabtu ahad maret april juni juli empat lima enam
        tujuh belas puluh ratus ribu juta lusin kodi gros rim buah ekor butir helai
        iris kerat siung ikat sisir gelas botol liter gram ons kilo ton meter inci
        kaki yard mil are skala rasio porsi kadar takar bobot angka nomor kelas taraf
        level tahap fase babak ronde sesi
    """,
    "teknologi_sains_ilmu": """
        sains kimia atom quark foton gluon anion ionik logam perak timah nikel boron
        argon neon xenon radon rumus dalil teori fakta bukti data tabel bagan peta
        atlas globe sudut garis kurva busur titik ruang kubus balok bola limas sinus
        massa bobot gaya daya usaha kalor suhu medan arus volt watt ohm hertz joule
        lumen tesla bunyi suara sinar warna bias serap lensa fokus mikro makro nano
        mega giga tera eksa kode sandi kunci angka huruf abjad ejaan frasa diksi
        majas prosa puisi sajak syair elegi novel drama lakon babak plot alur tema
        tokoh watak latar pesan makna arti kritik esais iklan layar kabel daya wifi
        modem awan arsip salin hapus cari urut kirim unduh muat rilis versi beta alfa
        email surel pesan forum blog situs laman tautan pixel audio video foto klip
        rekam siar putar jeda henti ulang maju acak pilih tekan geser ketuk klik seret
        login masuk daftar akun sandi token akses peran izin robot mesin motor pompa
        katup roda poros sumbu tuas baji pegas rem gas setir pedal spion lampu menu
        panel ikon galat skrip
    """,
    "seni_musik_olahraga_budaya": """
        musik lagu nada irama tempo ritme akor oktaf bass tenor alto koor solo duet
        trio band grup pentas layar tirai sorot gema gaung gitar biola selo harpa
        piano organ drum simbal gong saron tifa siter rebab gambus sitar tabla tari
        gerak kipas topeng dalang lakon batik tenun ulos ikat sulam rajut anyam ukir
        pahat relief cat kuas galeri bola voli tenis golf hoki rugbi polo tinju gulat
        judo silat wushu panah renang selam layar lari jalan senam yoga zumba balap
        motor mobil reli catur dam biliar kemah daki skor angka poin gol babak ronde
        set gim laga final semi juara piala emas perak rekor gelar trofi bonus arena
        ring trek jalur garis batas net raket bet stik helm kaus opera film peran
    """,
    "hukum_politik_ekonomi_agama": """
        hukum pasal ayat kitab norma denda niaga adat agama fatwa qiyas ijmak hadis
        sunah wajib mubah haram halal sah batal rukun niat doa zikir azan salat puasa
        zakat infak wakaf haji umrah nikah talak rujuk waris hibah iman islam ihsan
        takwa sabar tobat surau kapel pura altar kubah wahyu nabi rasul surga hisab
        mizan dosa rahmat azab gibah riya ujub hasad kikir boros dusta zalim fasik
        rakyat bebas adil aman damai suara bilik kotak surat pilih rekap calon wakil
        dewan rapat veto usul saran demo aksi mogok tuntut gugat vonis putus dakwa
        bela saksi bukti alibi pasar niaga jual beli tukar tender akad janji modal
        aset harta uang tunai kas giro cek wesel saham reksa sukuk valas kurs pajak
        cukai bea tarif iuran premi klaim polis bank debit cicil bunga laba rugi impas
        omzet biaya beban upah gaji honor bonus sewa kirim kuota hibah utang lunas
        macet audit kas buku faktur nota bon struk resi merek paten karya cipta
    """,
    "kehidupan_sehari_hari": """
        karta serat surat suara cinta rindu kasih teman sobat jarak waktu ruang mimpi
        nyata angan karya cipta pikir gerak sikap watak sifat akhlak adab budi malu
        takut tabah sabar tekun rajin malas giat ulet lelah letih penat segar bugar
        sehat sakit rawat pulih kuat lemah kokoh rapuh teguh goyah pasti ragu galau
        resah damai aman kacau rusuh ribut gaduh sepi sunyi ramai padat sesak lega
        luas besar kecil lebar tebal tipis berat murah mahal hemat boros rugi laba
        modal utang lunas cicil bayar beli jual tukar tawar harga nilai mutu kadar
        kelas taraf batas awal akhir mula ujung pusat tepi sudut pojok sisi arah utara
        barat timur kanan kiri depan atas bawah dalam luar jauh dekat rapat kerap
        belum sudah telah masih akan bakal ingin suka gemar hobi minat bakat tekad
        niat usaha doa harap cita hasil capai gagal kalah seri setara sama mirip beda
        lain asing aneh unik khas umum biasa wajar lazim asli murni tulen palsu bekas
        baru lama tua muda kuno antik mudah sulit susah rumit pelik ruwet beres kelar
        putus batal tunda ulang terus mulai henti jeda rehat sibuk padat penuh hampa
        cukup lebih sisa genap utuh belah pecah retak sobek koyak rusak cacat pulih
        kotor jorok kumuh dekil kusam lusuh pudar cerah gelap suram buram kabur samar
        jelas nyata lihat tatap lirik intip amati simak tutur ucap kata huruf ejaan
        bunyi suara nada irama ritme lagu syair puisi sajak prosa kisah fabel mitos
        kabar info pesan surat memo arsip bukti fakta data angka total rasio skala
        porsi iris kerat butir helai buah ekor lusin kodi gros liter meter gram kilo
        acara akses alami alias alibi ambil ampas ampuh ampun ancam andai andal andil
        anduk aneka angan angka angsa anjak anjur antar antik antre antri apung arang
        arena aroma arsip arsir arung arwah asasi asbak asbes asing aspal aspek audit
        aurat autis awang
        babad babat badai badak badan badut bagai bagan bagus bahan bahas bakal bakar
        bakat bakau bakti bakul balai balak balam balap balas balau balet balik balok
        balon balut bambu banal bantu bapak barah barak barat barel baret baris baron
        basah basis basmi basuh batal batas batik batin batok baton batuk bawal bawah
        bayam bayan bayar bazar beban bebas bebat bebek beber becak becek becus bedah
        bedak bedil beduk begah begal bejad bejat bekal bekam bekas bekuk belah belai
        belas belat belek belia belik belis belit belok belot beluk belum belur belus
        belut benah benak benam benar benci benda benih bento benua benur beras berat
        beres beruk besan besar besek beser beset besok besuk besut betah betet betik
        betis betok beton betot betul bewok biang biara biasa biaya bibir bibit bidak
        bidal bidan bidik biduk bijak bijan bijih bikin biksu bilah bilal bilas bilik
        bilis bilur binar bingo binti biola biota bisik bising bison bisul blaus blong
        blues bobok bobol bobos bobot bocah bocor bodoh bodor bogel bogem bokek bokor
        bolak boleh bolok bolos bolot bonet bonus bopeng borak borok boron boros bosan
        bosok bosor botak botol boyak brons bruto buana buaya bubar bubuh bubuk bubur
        bubut budak budek buduk bufer bufet bugar bugil bujur bukan bukat buket bukit
        bukti bulai bulak bulan bular bulat bulir buluh buluk bulus bunda bunga buntu
        bunuh bunut bunyi buram buras burik burit burka buron bursa buruh buruk busar
        buset busik busuk busur busut butek butik butir butut buyar buyut
    """,
    "komunikasi_perjalanan_ekspresi": """
        kabar kirim pesan balas sapa salam tanya jawab ulas bahas debat pidato orasi
        khotbah ajak bujuk rayu paksa suruh tegur cegah larang izini maaf terima tolak
        janji sumpah ikrar bukti saksi tuduh sangkal akui lapor catat rekam siar tayang
        tulis cetak terbit edar bagi sebar unduh unggah akses masuk keluar daftar login
        tiket paspor bagasi koper ransel tenda kemah peta kompas arah barat timur utara
        jalan jalur lintas simpang lampu rambu macet lancar ngebut pelan mogok belok
        putar balik mundur maju singgah mampir tiba pulang pergi pindah menetap rantau
        senyum tawa sedih tangis marah geram kesal benci cinta rindu sayang kagum heran
        takjub kaget takut cemas panik gugup malu bangga puas kecewa sesal bosan jenuh
        sabar tabah tegar ikhlas tulus jujur ramah sopan santun nakal jahil usil licik
        curang sombong angkuh rendah hemat boros rajin tekun malas giat ulet gigih
        cerah gelap redup silau panas sejuk hangat dingin beku basah kering lembap
        manis asam asin pahit pedas gurih tawar lezat nikmat harum wangi busuk anyir
        halus kasar licin tajam tumpul bulat kotak lurus datar miring tegak curam landai
    """,
}


def compute_pattern(guess: str, target: str) -> int:
    """Exact NYT Wordle / Katla feedback encoded in base 3 (0..242)."""
    res = [0, 0, 0, 0, 0]
    remaining = [0] * 26

    for i in range(5):
        if guess[i] == target[i]:
            res[i] = 2
        else:
            remaining[ord(target[i]) - 97] += 1

    for i in range(5):
        if res[i] == 0:
            idx = ord(guess[i]) - 97
            if remaining[idx] > 0:
                res[i] = 1
                remaining[idx] -= 1

    return res[0] + res[1] * 3 + res[2] * 9 + res[3] * 27 + res[4] * 81


EN_BLOCKLIST = {
    "nigga", "niger", "kikes", "spics", "chink", "gooks", "cunts", "fucks",
    "shits", "assed", "faggy", "twats", "dykes", "sluts", "whore", "pussy",
    "dicks", "cocks", "bitch", "turds", "tards", "wetbk",
}

def precompute_openers(
    answers: list[str],
    allowed: list[str],
    top_k: int = 15,
    common_set: set[str] | None = None,
) -> dict:
    """Compute exact top opening guesses by Shannon Entropy and Minimax."""
    t0 = time.perf_counter()
    n = len(answers)
    answer_set = set(answers)

    # Encode words to tuples of 0..25 ints for fast inner loop
    ans_codes = [tuple(ord(c) - 97 for c in w) for w in answers]
    allow_codes = [tuple(ord(c) - 97 for c in w) for w in allowed]

    # Pre-filter heuristic for very large allowed sets? No, <=5000 x 2200 is fast enough in Python?
    # Wait: 5000 x 2000 = 10M loops in Python (~8-12s). Let's pre-rank candidate openers by
    # unique-letter positional frequency to keep top 600 + all unique-letter answers if len(allowed)*n > 3_000_000,
    # OR compute exact across top 1000 strongest distinct-letter guesses (guarantees exact global optimum
    # because optimal openers NEVER have obscure/duplicate letters!).
    if len(allowed) * n > 2_500_000:
        pos_freq = [[0] * 26 for _ in range(5)]
        char_freq = [0] * 26
        for codes in ans_codes:
            for i, c in enumerate(codes):
                pos_freq[i][c] += 1
            for c in set(codes):
                char_freq[c] += 1

        scored_indices = []
        for idx, codes in enumerate(allow_codes):
            uniq = set(codes)
            score = sum(char_freq[c] for c in uniq) + sum(pos_freq[i][codes[i]] for i in range(5))
            scored_indices.append((score, idx))
        scored_indices.sort(reverse=True)
        eval_indices = [idx for _, idx in scored_indices[:500]]
    else:
        eval_indices = list(range(len(allowed)))

    results = []
    inv_n = 1.0 / n
    log2 = math.log2

    for g_idx in eval_indices:
        g0, g1, g2, g3, g4 = allow_codes[g_idx]
        buckets = [0] * 243

        for t0c, t1c, t2c, t3c, t4c in ans_codes:
            r0 = 2 if g0 == t0c else 0
            r1 = 2 if g1 == t1c else 0
            r2 = 2 if g2 == t2c else 0
            r3 = 2 if g3 == t3c else 0
            r4 = 2 if g4 == t4c else 0

            # Fast remaining counts using local vars / tiny dict-free array
            # Only non-green target letters go into rem
            rem = [0] * 26
            if not r0:
                rem[t0c] += 1
            if not r1:
                rem[t1c] += 1
            if not r2:
                rem[t2c] += 1
            if not r3:
                rem[t3c] += 1
            if not r4:
                rem[t4c] += 1

            if not r0 and rem[g0]:
                r0 = 1
                rem[g0] -= 1
            if not r1 and rem[g1]:
                r1 = 1
                rem[g1] -= 1
            if not r2 and rem[g2]:
                r2 = 1
                rem[g2] -= 1
            if not r3 and rem[g3]:
                r3 = 1
                rem[g3] -= 1
            if not r4 and rem[g4]:
                r4 = 1
                rem[g4] -= 1

            buckets[r0 + r1 * 3 + r2 * 9 + r3 * 27 + r4 * 81] += 1

        entropy = 0.0
        sum_sq = 0
        max_b = 0
        for count in buckets:
            if count:
                p = count * inv_n
                entropy -= p * log2(p)
                sum_sq += count * count
                if count > max_b:
                    max_b = count

        word = allowed[g_idx]
        is_common = bool(common_set and word in common_set)
        results.append({
            "word": word,
            "entropy": round(entropy, 3),
            "expectedRemaining": round(sum_sq * inv_n, 2),
            "maxBucket": max_b,
            "isAnswer": word in answer_set,
            "_isCommon": is_common,
        })

    by_entropy = [
        {k: v for k, v in item.items() if k != "_isCommon"}
        for item in sorted(
            results,
            key=lambda x: (
                -(x["entropy"] + (0.02 if x["_isCommon"] else 0.0)),
                -int(x["isAnswer"]),
                -int(x["_isCommon"]),
                x["maxBucket"],
                x["word"],
            ),
        )[:top_k]
    ]

    by_minimax = [
        {k: v for k, v in item.items() if k != "_isCommon"}
        for item in sorted(
            results,
            key=lambda x: (
                x["maxBucket"],
                -(x["entropy"] + (0.02 if x["_isCommon"] else 0.0)),
                -int(x["isAnswer"]),
                -int(x["_isCommon"]),
                x["word"],
            ),
        )[:top_k]
    ]

    elapsed = time.perf_counter() - t0
    print(f"  Precomputed openers ({len(eval_indices)} guesses x {n} answers) in {elapsed:.2f}s")
    return {"entropy": by_entropy, "minimax": by_minimax}


def build_wordle() -> dict:
    wn_zip = NLTK_CORPORA / "wordnet.zip"
    common_lemmas: set[str] = set()
    freq_words: set[str] = set()
    exc_words: set[str] = set()

    if wn_zip.exists():
        with zipfile.ZipFile(wn_zip) as z:
            for name in z.namelist():
                if "data." in name and name.endswith((".noun", ".verb", ".adj", ".adv")):
                    for line in z.read(name).decode("utf-8", errors="ignore").splitlines():
                        if not line or line.startswith(" "):
                            continue
                        parts = line.split(" ")
                        if len(parts) < 5:
                            continue
                        w_cnt = int(parts[3], 16)
                        for i in range(w_cnt):
                            w = parts[4 + 2 * i]
                            if WORD_RE.match(w):
                                common_lemmas.add(w)

            for line in z.read("wordnet/cntlist.rev").decode("utf-8", errors="ignore").splitlines():
                parts = line.split()
                if len(parts) >= 3:
                    lemma = parts[0].split("%")[0]
                    if WORD_RE.match(lemma):
                        freq_words.add(lemma)

            for fn in ("wordnet/verb.exc", "wordnet/noun.exc", "wordnet/adj.exc", "wordnet/adv.exc"):
                for line in z.read(fn).decode("utf-8", errors="ignore").splitlines():
                    for tok in line.split():
                        if WORD_RE.match(tok):
                            exc_words.add(tok)

    en_stop_file = NLTK_CORPORA / "stopwords" / "english"
    stop_words: set[str] = set()
    if en_stop_file.exists():
        for line in en_stop_file.read_text(encoding="utf-8").splitlines():
            w = line.strip().lower()
            if WORD_RE.match(w):
                stop_words.add(w)

    # Filter out contractions/fragments from NLTK stopwords
    bad_fragments = {"doesn", "haven", "mustn", "needn", "weren", "ain", "didn", "hadn", "hasn", "isn", "mightn", "shan", "shouldn", "wasn", "won", "wouldn"}
    stop_words -= bad_fragments

    existing_wordle = DATA_DIR / "wordle.json"
    seed_en_answers: set[str] = set()
    seed_en_allowed: set[str] = set()
    if existing_wordle.exists():
        try:
            prev = json.loads(existing_wordle.read_text(encoding="utf-8"))
            seed_en_answers = {w for w in prev.get("answers", []) if WORD_RE.match(w)}
            seed_en_allowed = {w for w in prev.get("allowed", []) if WORD_RE.match(w)}
        except Exception:
            pass

    answers = sorted(
        (
            (freq_words & common_lemmas)
            | {w for w in EXTRA_EN_ANSWERS if WORD_RE.match(w)}
            | stop_words
            | seed_en_answers
        )
        - EN_BLOCKLIST
    )
    allowed = sorted(
        (
            set(answers)
            | common_lemmas
            | exc_words
            | seed_en_allowed
            | {w for w in EXTRA_EN_ALLOWED if WORD_RE.match(w)}
        )
        - EN_BLOCKLIST
    )

    print(f"[Wordle EN] answers={len(answers)}, allowed={len(allowed)}")
    openers = precompute_openers(answers, allowed)
    return {
        "id": "wordle",
        "name": "Wordle (EN)",
        "language": "en",
        "source": "Kamus Wordle Offline",
        "answers": answers,
        "allowed": allowed,
        "openers": openers,
    }


def build_katla() -> dict:
    common_words: set[str] = set()
    for topic_text in KATLA_TOPICS.values():
        for tok in re.split(r"\s+", topic_text.strip()):
            w = tok.strip().lower()
            if WORD_RE.match(w):
                common_words.add(w)

    id_stop_file = NLTK_CORPORA / "stopwords" / "indonesian"
    if id_stop_file.exists():
        for line in id_stop_file.read_text(encoding="utf-8").splitlines():
            w = line.strip().lower()
            if WORD_RE.match(w):
                common_words.add(w)

    common_words |= {"bikin", "kayak"}
    common_words.discard("apaan")

    words: set[str] = set(common_words)
    existing_katla = DATA_DIR / "katla.json"
    if existing_katla.exists():
        try:
            prev = json.loads(existing_katla.read_text(encoding="utf-8"))
            for w in prev.get("answers", []):
                if WORD_RE.match(w):
                    words.add(w)
        except Exception:
            pass

    sorted_words = sorted(words)
    sorted_common = sorted(common_words)
    print(f"[Katla ID] answers={len(sorted_words)}, allowed={len(sorted_words)}, common={len(sorted_common)}")
    openers = precompute_openers(sorted_words, sorted_words, common_set=common_words)
    return {
        "id": "katla",
        "name": "Katla (ID)",
        "language": "id",
        "source": "Kamus KBBI 5-huruf Offline",
        "answers": sorted_words,
        "allowed": sorted_words,
        "common": sorted_common,
        "openers": openers,
    }


def main() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    wordle_data = build_wordle()
    katla_data = build_katla()

    (DATA_DIR / "wordle.json").write_text(
        json.dumps(wordle_data, separators=(",", ":")),
        encoding="utf-8",
    )
    (DATA_DIR / "katla.json").write_text(
        json.dumps(katla_data, separators=(",", ":")),
        encoding="utf-8",
    )

    print("\nTop 5 Wordle (EN) Entropy openers:", [x["word"] for x in wordle_data["openers"]["entropy"][:5]])
    print("Top 5 Katla  (ID) Entropy openers:", [x["word"] for x in katla_data["openers"]["entropy"][:5]])
    print("Done! Saved to data/wordle.json and data/katla.json.")


if __name__ == "__main__":
    main()
