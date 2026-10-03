#!/bin/zsh
# 🎨 방 테마별 가구 — 방 배경(마왕성·사이버·대리석·숲)에 어울리는 가구를 이 맥의 Z-Image로 그린다. (돈·한도를 쓰지 않는다, 한 장에 2분쯤)
# 사용법: scripts/gen-theme-furniture.sh [테마 ...]   (없으면 demon cyber marble forest 전부)
#         ONLY="bed shelf" scripts/gen-theme-furniture.sh demon   ← 일부 가구만
# 이미 그린 것은 건너뛰므로, 끊겨도(재부팅해도) 다시 실행하면 이어서 한다. (같은 것을 두 번 띄우지 않도록, 이미 돌고 있으면 그만둔다)
# 원본: art-src/iso/<테마>/<가구>.png → 게임용: app/src/assets/iso/<테마>/<가구>.webp (scripts/iso-cutout.sh가 만든다)
# 오래 걸리니 이렇게 돌린다:  nohup caffeinate -i scripts/gen-theme-furniture.sh > art-src/theme-furniture.log 2>&1 &
cd "$(dirname "$0")/.."
themes=("$@"); [[ ${#themes} -eq 0 ]] && themes=(demon cyber marble forest)
if [[ $(pgrep -f "zsh.*gen-theme-furniture.sh" | grep -v "^$$\$" | wc -l) -gt 0 ]]; then echo "이미 그리는 중이에요 — 끝난 뒤에 다시 실행해 주세요."; exit 0; fi

ISO="isometric view, 30 degree isometric projection, cute cozy game asset, soft anime illustration style, warm lighting, painterly, clean silhouette"
OBJ="single object only, isolated on a plain pure white background, $ISO"

gen() { # 테마 이름 시드 설명
  [[ -n $ONLY && " $ONLY " != *" $2 "* ]] && return
  out="art-src/iso/$1/$2.png"; mkdir -p "art-src/iso/$1"
  if [[ ! -f $out ]]; then
    HF_HOME=media/hf media/.venv/bin/mflux-generate-z-image-turbo --model filipstrand/Z-Image-Turbo-mflux-4bit \
      --prompt "$4, $OBJ" --width 768 --height 768 --steps 9 --seed $3 --output $out >/dev/null 2>&1 && echo "그림 $1/$2" || { echo "실패 $1/$2"; return; }
  fi
  [[ -f app/src/assets/iso/$1/$2.webp ]] || scripts/iso-cutout.sh "$1/$2"
}

# 테마마다: 재료(M) · 천(C) · 불빛(L) · 화분(P) · 깔개(R)
for t in $themes; do
  case $t in
    demon)  M="gothic dark ebony wood with wrought iron trim and small horn ornaments"; C="deep purple velvet"; L="a dim amber candle lantern"
            P="a dark thorny rose bush with crimson roses in a black iron pot"; R="a round dark crimson and black rug with a gold crescent moon and stars pattern" ;;
    cyber)  M="sleek dark gunmetal with glowing cyan and magenta neon light strips"; C="dark padded synthetic fabric"; L="a glowing cyan neon tube"
            P="a small bonsai tree under a glowing glass dome on a dark metal base"; R="a round dark rug with glowing cyan circuit line patterns" ;;
    marble) M="polished white marble with gold trim and small Greek column details"; C="soft white linen with gold embroidery"; L="a golden oil lamp"
            P="a small laurel tree in a white marble urn with gold bands"; R="a round royal blue rug with a gold Greek key border" ;;
    forest) M="rustic living wood made of twisting branches with green leaves and moss"; C="a soft leaf-green woven blanket"; L="a glowing firefly jar"
            P="a big fern with tiny glowing mushrooms in a hollow tree stump"; R="a round rug woven from green moss and tiny wildflowers" ;;
    *) echo "모르는 테마: $t"; continue ;;
  esac
  gen $t bed        31 "a single bed made of $M, covered with $C and a plump pillow"
  gen $t shelf      31 "a tall bookshelf made of $M, filled with colorful books"
  gen $t wardrobe   31 "a tall wardrobe with two doors made of $M"
  gen $t desk       31 "a writing desk made of $M with $L and an open book on it, with a matching chair"
  gen $t armchair   31 "a cozy armchair made of $M, upholstered in $C"
  gen $t clock      31 "a tall grandfather clock made of $M with a swinging pendulum"
  gen $t door       31 "a standalone arched door in its frame made of $M, with $L above it"
  gen $t corkboard  31 "a standing A-frame notice board made of $M, covered with colorful pinned paper notes"
  gen $t toolrack   31 "a low standing tool rack made of $M with hooks holding a quill, a magnifying glass, a wrench and paintbrushes"
  gen $t chalkboard 31 "an A-frame standing chalkboard with a frame made of $M"
  gen $t calendar   31 "a small standing signboard made of $M with a paper monthly calendar pinned on it"
  gen $t easel      31 "a painter's easel made of $M holding a blank white canvas"
  gen $t mailbox    31 "a mailbox on a short post made of $M, with a small bell and a letter sticking out"
  gen $t plant      31 "$P"
  gen $t rug        31 "$R lying flat"
  # 두뇌 수정 · 상점 가구 · 직업 물건
  gen $t brain      31 "a large clear glowing crystal floating above a small pedestal made of $M"
  gen $t lamp       31 "a tall floor lamp made of $M with a warm glowing shade"
  gen $t flowers    31 "a vase of pastel wildflowers on a small round stool made of $M"
  gen $t globe      31 "an antique standing globe on a carved stand made of $M"
  gen $t beanbag    31 "a big squishy beanbag chair covered in $C"
  gen $t catbed     31 "a fluffy orange cat curled up asleep on a round cushion covered in $C"
  gen $t telescope  31 "a brass telescope on a tripod made of $M"
  gen $t aquarium   31 "a round glass fish bowl with goldfish on a short stand made of $M"
  gen $t piano      31 "a small upright piano made of $M"
  gen $t fireplace  31 "a cozy fireplace made of $M with a warm crackling fire inside"
  gen $t job-coding    31 "a small desk made of $M with a chunky retro computer with a glowing green screen and a keyboard"
  gen $t job-knowledge 31 "a tall stack of old leather books with a brass magnifying glass and a rolled map on top, resting on a low plinth made of $M"
  gen $t job-writing   31 "a vintage typewriter with a sheet of paper on a small writing stand made of $M"
  gen $t job-reasoning 31 "a neat filing cabinet made of $M with three drawers and paper folders sticking out of the top"
  gen $t job-empathy   31 "a low round tea table made of $M with a teapot, two cups and a folded cloth"
  gen $t job-trust     31 "a small open key cabinet made of $M with rows of hanging brass keys and a silver bell on top"
  gen $t job-art       31 "a painter's cart made of $M holding paint tubes, brushes and a wooden palette"
done
echo "끝"
