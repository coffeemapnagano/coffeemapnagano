/* ===========================================
   Pour-Over Calculator
   =========================================== */

// ─── セキュリティ: ユーザー入力のHTMLエスケープ ───
function poEsc(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// ─── Audio Engine ──────────────────────────
class PourOverAudio {
    constructor() { this.ctx = null; }
    init() {
        if (!this.ctx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (AC) this.ctx = new AC();
        }
        return this.ctx;
    }
    async resume() {
        if (this.init() && this.ctx.state === 'suspended') await this.ctx.resume();
    }
    playTone(freq, duration, vol) {
        if (!this.ctx || vol <= 0) return;
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
        osc.type = 'sine';
        const now = this.ctx.currentTime;
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(vol, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
        osc.start(now);
        osc.stop(now + duration + 0.1);
        setTimeout(() => { osc.disconnect(); gain.disconnect(); }, (duration + 0.2) * 1000);
    }
}
const poAudio = new PourOverAudio();

// ─── State ──────────────────────────────
let poState = {
    coffeeGrams: 15,
    ratio: 16,
    steps: [
        { id: 1, name: '蒸らし', water: 30, time: 30, description: '全体にお湯を注ぎガスを抜く' },
        { id: 2, name: 'ステップ1', water: 90, time: 30, description: '' },
        { id: 3, name: 'ステップ2', water: 120, time: 45, description: '' },
    ],
    mode: 'build',     // 'build' | 'timer'
    volume: 0.5,
    timerActive: false,
    currentTime: 0,
    currentStepIndex: 0,
    isPreparing: false,
    countdownTime: 10,
    timerInterval: null,
    editingStep: null,
};

// ─── 計算 ──────────────────────────────
function poTargetWater() { return Math.round(poState.coffeeGrams * poState.ratio); }
function poTotalWater() { return poState.steps.reduce((s, st) => s + Number(st.water), 0); }
function poTotalTime() { return poState.steps.reduce((s, st) => s + Number(st.time), 0); }
function poFormatTime(sec) { return Math.floor(sec/60) + ':' + (sec%60).toString().padStart(2,'0'); }

// ─── ビルドモード描画 ──────────────────────
function poRenderBuild() {
    const el = document.getElementById('poContent');
    const target = poTargetWater();
    const totalW = poTotalWater();
    const totalT = poTotalTime();
    const pct = Math.min((totalW / target) * 100, 100);
    const overBudget = totalW > target;

    el.innerHTML = `
        <!-- 設定カード -->
        <div class="bg-white p-6 rounded-sm border border-[#E6E2DD] space-y-6">
            <!-- コーヒー豆 -->
            <div>
                <div class="flex justify-between items-end mb-3">
                    <label class="text-sm font-medium text-[#43342E] flex items-center gap-2">
                        <i data-lucide="coffee" class="w-4 h-4 text-[#8D8075]"></i> コーヒー豆の量
                    </label>
                    <div><span class="text-2xl font-bold text-[#43342E]">${poState.coffeeGrams}</span><span class="text-xs text-[#8D8075] ml-1">g</span></div>
                </div>
                <input type="range" min="8" max="40" step="1" value="${poState.coffeeGrams}" class="tool-slider w-full" oninput="poState.coffeeGrams=Number(this.value); poRenderBuild()">
            </div>
            <!-- 比率 -->
            <div>
                <div class="flex justify-between items-end mb-3">
                    <label class="text-sm font-medium text-[#43342E] flex items-center gap-2">
                        <i data-lucide="droplets" class="w-4 h-4 text-[#8D8075]"></i> 比率
                    </label>
                    <div><span class="text-2xl font-bold text-[#43342E]">1:${poState.ratio}</span></div>
                </div>
                <input type="range" min="10" max="20" step="0.5" value="${poState.ratio}" class="tool-slider w-full" oninput="poState.ratio=Number(this.value); poRenderBuild()">
            </div>
            <div class="h-px bg-[#E6E2DD]"></div>
            <!-- 結果 -->
            <div class="flex justify-between items-end">
                <div>
                    <p class="text-[10px] text-[#8D8075] font-bold uppercase mb-1">比率から算出した目標湯量</p>
                    <p class="text-3xl font-bold text-[#43342E]">${target}<span class="text-base text-[#8D8075] ml-1">ml</span></p>
                </div>
                <div class="text-right">
                    <p class="text-[10px] text-[#8D8075] font-bold uppercase mb-1">ステップ合計湯量</p>
                    <p class="text-xl font-bold ${overBudget ? 'text-red-500' : 'text-[#6B8E23]'}">${totalW}<span class="text-sm text-[#8D8075] ml-1">ml</span></p>
                </div>
            </div>
            <!-- プログレスバー -->
            <div class="w-full bg-[#E6E2DD] rounded-full h-2 overflow-hidden">
                <div class="h-2 rounded-full transition-all duration-500 ${overBudget ? 'bg-red-400' : 'bg-[#6B8E23]'}" style="width:${pct}%"></div>
            </div>
        </div>

        <!-- ステップ一覧 -->
        <div>
            <div class="flex justify-between items-center mb-4">
                <h3 class="text-lg serif font-bold text-[#43342E]">抽出ステップ</h3>
                <span class="text-xs font-bold bg-[#F0F5E4] text-[#6B8E23] px-3 py-1.5 rounded-full">Total: ${poFormatTime(totalT)}</span>
            </div>
            <div class="space-y-3">
                ${poState.steps.map((step, i) => {
                    const prevW = poState.steps.slice(0, i).reduce((s, st) => s + Number(st.water), 0);
                    const endW = prevW + Number(step.water);
                    return `
                        <div onclick="poOpenEditStep(${step.id})" class="bg-white p-4 border border-[#E6E2DD] hover:border-[#43342E] transition-all cursor-pointer group flex justify-between items-center">
                            <div class="flex-1">
                                <div class="flex items-center gap-2 mb-1">
                                    <span class="w-6 h-6 rounded-full bg-[#F0F5E4] text-[#8D8075] text-xs font-bold flex items-center justify-center">${i+1}</span>
                                    <h4 class="font-bold text-[#43342E]">${poEsc(step.name)}</h4>
                                </div>
                                <p class="text-xs text-[#8D8075] ml-8 truncate">${poEsc(step.description || 'メモなし')}</p>
                            </div>
                            <div class="text-right ml-4">
                                <div class="text-sm font-bold text-[#6B8E23]">${step.water}ml <span class="text-[10px] text-[#8D8075] font-normal">(${endW}ml)</span></div>
                                <div class="text-xs font-bold text-[#43342E] flex items-center justify-end gap-1 mt-0.5">
                                    <i data-lucide="clock" class="w-3 h-3"></i> ${step.time}s
                                </div>
                            </div>
                        </div>
                    `;
                }).join('')}
                <button onclick="poOpenAddStep()" class="w-full py-4 border-2 border-dashed border-[#D1CEC7] text-[#8D8075] font-medium hover:bg-[#F0F5E4] hover:border-[#6B8E23] hover:text-[#6B8E23] transition-all flex items-center justify-center gap-2">
                    <i data-lucide="plus" class="w-5 h-5"></i> ステップを追加
                </button>
            </div>
        </div>

        <!-- タイマーボタン -->
        <button onclick="poStartTimerMode()" class="w-full py-5 bg-[#43342E] text-white rounded-sm shadow-lg flex items-center justify-center gap-3 group relative overflow-hidden">
            <span class="absolute inset-0 w-full h-full bg-white/5 scale-x-0 group-hover:scale-x-100 transition-transform origin-left"></span>
            <i data-lucide="play" class="w-5 h-5"></i>
            <span class="serif text-base tracking-widest font-medium">タイマー画面へ</span>
        </button>
    `;
    lucide.createIcons();
}

// ─── タイマーモード描画 ──────────────────────
function poRenderTimer() {
    const el = document.getElementById('poContent');
    const steps = poState.steps;
    const activeStep = steps[poState.currentStepIndex];
    const isFinished = poState.currentStepIndex >= steps.length;
    const totalW = poTotalWater();

    let progress = 0, remaining = 0, mainText = '', subText = '';

    if (poState.isPreparing) {
        progress = Math.min(Math.max((10 - poState.countdownTime) / 10, 0), 1);
        remaining = poState.countdownTime;
        mainText = poState.countdownTime.toString();
        subText = '準備中';
    } else if (!isFinished && activeStep) {
        const prevTime = steps.slice(0, poState.currentStepIndex).reduce((s, st) => s + Number(st.time), 0);
        const stepEnd = prevTime + Number(activeStep.time);
        remaining = Math.max(0, stepEnd - poState.currentTime);
        const dur = Number(activeStep.time) || 1;
        progress = Math.min(Math.max((dur - remaining) / dur, 0), 1);
        mainText = remaining.toString();
        subText = '残り時間';
    }

    const radius = 120;
    const circ = 2 * Math.PI * radius;
    const offset = circ - (progress * circ);
    const prevWater = steps.slice(0, poState.currentStepIndex).reduce((s, st) => s + Number(st.water), 0);
    const stepTargetWater = prevWater + (activeStep ? Number(activeStep.water) : 0);
    const nextStep = steps[poState.currentStepIndex + 1];
    const strokeColor = poState.isPreparing ? '#6B8E23' : (remaining <= 5 ? '#ef4444' : '#43342E');

    if (isFinished) {
        el.innerHTML = `
            <div class="flex flex-col items-center justify-center py-20 text-center">
                <div class="w-20 h-20 bg-[#6B8E23] rounded-full flex items-center justify-center mb-6 shadow-xl">
                    <i data-lucide="coffee" class="w-10 h-10 text-white"></i>
                </div>
                <h2 class="text-2xl serif font-bold text-[#43342E] mb-2">Enjoy Coffee!</h2>
                <p class="text-sm text-[#8D8075]">抽出完了です。</p>
                <div class="flex gap-3 mt-8">
                    <button onclick="poResetTimer(); poState.mode='build'; poRenderBuild();" class="px-6 py-3 border border-[#E6E2DD] rounded-sm text-sm font-medium text-[#43342E] hover:border-[#43342E] transition-colors">レシピに戻る</button>
                    <button onclick="poResetTimer(); poRenderTimer();" class="px-6 py-3 bg-[#43342E] text-white rounded-sm text-sm font-medium">もう一度</button>
                </div>
            </div>
        `;
        lucide.createIcons();
        return;
    }

    el.innerHTML = `
        <!-- タイマーヘッダー -->
        <div class="bg-white border border-[#E6E2DD] p-4 rounded-sm">
            <div class="flex justify-between items-center">
                <div class="flex gap-6">
                    <div><p class="text-[9px] text-[#8D8075] font-bold uppercase tracking-wider">Total Time</p>
                    <p class="text-xl font-bold text-[#43342E] font-mono">${poFormatTime(poState.currentTime)}</p></div>
                    ${!poState.isPreparing ? `<div><p class="text-[9px] text-[#8D8075] font-bold uppercase tracking-wider">Total Water</p>
                    <p class="text-xl font-bold text-[#6B8E23] font-mono">${totalW}ml</p></div>` : ''}
                </div>
                <div class="flex items-center gap-2">
                    <span class="text-xs font-bold px-2 py-1 rounded-full border ${
                        poState.isPreparing ? 'text-[#6B8E23] border-[#6B8E23] bg-[#F0F5E4]' :
                        poState.timerActive ? 'text-[#43342E] border-[#43342E] bg-[#F0F5E4]' :
                        'text-[#8D8075] border-[#E6E2DD]'
                    }">${poState.isPreparing ? '準備中' : poState.timerActive ? '抽出中' : '停止中'}</span>
                </div>
            </div>
        </div>

        <!-- ステップ情報 -->
        <div class="text-center py-4">
            ${poState.isPreparing ? `
                <p class="text-[10px] text-[#6B8E23] font-bold uppercase tracking-wider mb-2">PREPARATION</p>
                <h2 class="text-xl serif font-bold text-[#43342E]">準備してください</h2>
                <p class="text-xs text-[#8D8075] mt-1">ドリッパーにお湯を注ぐ準備を...</p>
            ` : `
                <p class="text-[10px] text-[#43342E] font-bold uppercase tracking-wider mb-2">Step ${poState.currentStepIndex + 1} / ${steps.length}</p>
                <h2 class="text-xl serif font-bold text-[#43342E]">${poEsc(activeStep?.name || '')}</h2>
                <p class="text-xs text-[#8D8075] mt-1">${poEsc(activeStep?.description || 'お湯を注いでください')}</p>
            `}
        </div>

        <!-- 円形タイマー -->
        <div class="relative flex items-center justify-center my-4">
            <svg class="transform -rotate-90" width="240" height="240" viewBox="0 0 280 280">
                <circle cx="140" cy="140" r="${radius}" stroke="#E6E2DD" stroke-width="12" fill="transparent"/>
                <circle cx="140" cy="140" r="${radius}" stroke="${strokeColor}" stroke-width="12" fill="transparent"
                    stroke-dasharray="${circ}" stroke-dashoffset="${offset}" stroke-linecap="round"
                    style="transition: stroke-dashoffset 1s linear, stroke 0.3s"/>
            </svg>
            <div class="absolute inset-0 flex flex-col items-center justify-center text-center">
                <div class="text-[10px] text-[#8D8075] uppercase tracking-widest font-bold mb-1">${subText}</div>
                <div class="text-5xl font-bold tracking-tighter ${poState.isPreparing ? 'text-[#6B8E23]' : remaining <= 5 ? 'text-red-400' : 'text-[#43342E]'}">${mainText}</div>
                ${!poState.isPreparing ? `
                    <div class="mt-2 flex items-center gap-1 text-[#6B8E23] font-bold text-lg">
                        <i data-lucide="droplets" class="w-4 h-4"></i> ${stepTargetWater}<span class="text-xs text-[#8D8075]">ml</span>
                    </div>
                ` : `
                    <button onclick="poSkipPrep()" class="mt-3 text-xs font-bold text-[#8D8075] border border-[#E6E2DD] px-3 py-1 rounded-full hover:border-[#43342E] transition-colors">SKIP</button>
                `}
            </div>
        </div>

        ${!poState.isPreparing && nextStep ? `
        <!-- 次のステップ -->
        <div class="bg-white border border-[#E6E2DD] rounded-sm p-3 flex items-center gap-3">
            <div class="w-8 h-8 rounded-full bg-[#F0F5E4] flex items-center justify-center shrink-0">
                <i data-lucide="chevron-down" class="w-4 h-4 text-[#8D8075]"></i>
            </div>
            <div class="flex-1">
                <p class="text-[10px] text-[#8D8075] font-bold uppercase">Next Step</p>
                <div class="flex justify-between items-center">
                    <p class="text-sm font-bold text-[#43342E]">${poEsc(nextStep.name)}</p>
                    <div class="flex gap-2 text-xs font-bold">
                        <span class="text-[#6B8E23]">+${nextStep.water}ml</span>
                        <span class="text-[#43342E]">${nextStep.time}s</span>
                    </div>
                </div>
            </div>
        </div>
        ` : ''}

        <!-- コントロール -->
        <div class="flex gap-3 mt-4">
            <button onclick="poToggleTimer()" class="flex-1 py-4 rounded-sm font-bold flex items-center justify-center gap-2 text-base transition-all ${
                poState.timerActive 
                    ? 'bg-white border border-[#43342E] text-[#43342E]'
                    : 'bg-[#43342E] text-white shadow-lg'
            }">
                <i data-lucide="${poState.timerActive ? 'pause' : 'play'}" class="w-5 h-5"></i>
                ${poState.timerActive ? '一時停止' : (poState.currentTime === 0 && poState.countdownTime === 10 ? 'タイマー開始' : '再開')}
            </button>
            <button onclick="poResetTimer(); poRenderTimer();" class="px-4 py-4 bg-white border border-[#E6E2DD] text-[#43342E] rounded-sm font-bold flex items-center justify-center gap-2 hover:border-[#43342E] transition-colors">
                <i data-lucide="rotate-ccw" class="w-5 h-5"></i>
            </button>
            <button onclick="poStopTimerMode()" class="px-4 py-4 bg-white border border-[#E6E2DD] text-[#43342E] rounded-sm font-bold flex items-center justify-center gap-2 hover:border-[#43342E] transition-colors">
                <i data-lucide="x" class="w-5 h-5"></i>
            </button>
        </div>

        <!-- 音量 -->
        <div class="flex items-center gap-3 bg-white border border-[#E6E2DD] p-3 rounded-sm">
            <button onclick="poState.volume = poState.volume === 0 ? 0.5 : 0; poRenderTimer();" class="p-2 rounded-full ${poState.volume === 0 ? 'bg-red-50 text-red-400' : 'bg-[#F0F5E4] text-[#6B8E23]'}">
                <i data-lucide="${poState.volume === 0 ? 'volume-x' : 'volume-2'}" class="w-4 h-4"></i>
            </button>
            <input type="range" min="0" max="1" step="0.1" value="${poState.volume}" class="tool-slider flex-1" oninput="poState.volume=Number(this.value)">
        </div>
    `;
    lucide.createIcons();
}

// ─── タイマーロジック ──────────────────────
function poToggleTimer() {
    if (!poState.timerActive) {
        poAudio.resume();
        if (poState.currentTime === 0 && poState.countdownTime > 0) {
            poState.isPreparing = true;
        }
        poState.timerActive = true;
        poState.timerInterval = setInterval(poTimerTick, 1000);
    } else {
        poState.timerActive = false;
        clearInterval(poState.timerInterval);
    }
    poRenderTimer();
}

function poTimerTick() {
    if (poState.isPreparing) {
        poState.countdownTime--;
        if (poState.countdownTime <= 10 && poState.countdownTime > 0) poAudio.playTone(880, 0.1, poState.volume);
        if (poState.countdownTime === 0) {
            poAudio.playTone(1760, 0.4, poState.volume);
            poState.isPreparing = false;
        }
    } else {
        poState.currentTime++;
        // ステップ進行チェック
        let acc = 0;
        let foundIdx = -1;
        for (let i = 0; i < poState.steps.length; i++) {
            if (poState.currentTime >= acc && poState.currentTime < acc + poState.steps[i].time) {
                foundIdx = i; break;
            }
            acc += poState.steps[i].time;
        }
        if (foundIdx !== -1) {
            poState.currentStepIndex = foundIdx;
            // カウントダウン音
            const prevT = poState.steps.slice(0, foundIdx).reduce((s, st) => s + st.time, 0);
            const stepEnd = prevT + poState.steps[foundIdx].time;
            const rem = stepEnd - poState.currentTime;
            if (rem <= 10 && rem > 0) poAudio.playTone(880, 0.1, poState.volume);
            if (rem === 0) poAudio.playTone(1760, 0.3, poState.volume);
        } else if (poState.currentTime >= poTotalTime()) {
            poState.currentStepIndex = poState.steps.length;
            poState.timerActive = false;
            clearInterval(poState.timerInterval);
            poAudio.playTone(1760, 0.4, poState.volume);
        }
    }
    poRenderTimer();
}

function poResetTimer() {
    poState.timerActive = false;
    clearInterval(poState.timerInterval);
    poState.currentTime = 0;
    poState.currentStepIndex = 0;
    poState.isPreparing = false;
    poState.countdownTime = 10;
}

function poSkipPrep() {
    poState.isPreparing = false;
    poState.countdownTime = 0;
    poAudio.playTone(1760, 0.4, poState.volume);
    poRenderTimer();
}

function poStartTimerMode() {
    poState.mode = 'timer';
    poResetTimer();
    poRenderTimer();
}

function poStopTimerMode() {
    poResetTimer();
    poState.mode = 'build';
    poRenderBuild();
}

// ─── ステップ編集 ──────────────────────
function poOpenAddStep() {
    poState.editingStep = {
        id: Date.now(),
        name: `ステップ ${poState.steps.filter(s => s.name !== '蒸らし').length + 1}`,
        water: 50,
        time: 30,
        description: '',
        isNew: true
    };
    poRenderStepModal();
}

function poOpenEditStep(id) {
    const step = poState.steps.find(s => s.id === id);
    if (!step) return;
    poState.editingStep = { ...step, isNew: false };
    poRenderStepModal();
}

function poRenderStepModal() {
    const step = poState.editingStep;
    if (!step) return;
    const modal = document.getElementById('poStepModal');
    document.getElementById('poStepModalContent').innerHTML = `
        <div class="space-y-6">
            <div>
                <label class="block text-[10px] text-[#8D8075] font-bold uppercase tracking-wider mb-1">ステップ名</label>
                <input type="text" id="poStepName" value="${poEsc(step.name)}" 
                    class="w-full text-lg font-bold border-b-2 border-[#E6E2DD] focus:border-[#43342E] outline-none py-2 bg-transparent text-[#43342E]" placeholder="例: 1湯目">
            </div>
            <div class="bg-[#F0F5E4] p-5 rounded-sm border border-[#E6E2DD]">
                <div class="flex justify-between items-center mb-2">
                    <label class="text-sm font-bold text-[#6B8E23] flex items-center gap-1">
                        <i data-lucide="droplets" class="w-4 h-4"></i> 湯量 (ml)
                    </label>
                    <div class="flex items-baseline gap-1">
                        <input type="number" id="poStepWater" value="${step.water}" min="0" 
                            class="w-16 text-right text-2xl font-bold bg-transparent border-b border-transparent focus:border-[#6B8E23] outline-none text-[#43342E]">
                        <span class="text-sm font-bold text-[#6B8E23]">ml</span>
                    </div>
                </div>
                <input type="range" min="0" max="300" step="1" value="${step.water}" class="tool-slider w-full" 
                    oninput="document.getElementById('poStepWater').value=this.value">
            </div>
            <div class="bg-[#FFF8F0] p-5 rounded-sm border border-[#E6E2DD]">
                <div class="flex justify-between items-center mb-2">
                    <label class="text-sm font-bold text-[#43342E] flex items-center gap-1">
                        <i data-lucide="clock" class="w-4 h-4"></i> 時間 (秒)
                    </label>
                    <div class="flex items-baseline gap-1">
                        <input type="number" id="poStepTime" value="${step.time}" min="0" 
                            class="w-16 text-right text-2xl font-bold bg-transparent border-b border-transparent focus:border-[#43342E] outline-none text-[#43342E]">
                        <span class="text-sm font-bold text-[#43342E]">sec</span>
                    </div>
                </div>
                <input type="range" min="0" max="180" step="1" value="${step.time}" class="tool-slider w-full" 
                    oninput="document.getElementById('poStepTime').value=this.value">
            </div>
            <div>
                <label class="block text-[10px] text-[#8D8075] font-bold uppercase tracking-wider mb-1">メモ・コツ</label>
                <textarea id="poStepDesc" class="w-full bg-white border border-[#E6E2DD] rounded-sm p-4 text-sm text-[#43342E] focus:border-[#43342E] outline-none resize-none h-20"
                    placeholder="例: 円を描くように優しく注ぐ">${poEsc(step.description || '')}</textarea>
            </div>
        </div>
    `;
    
    // フッター
    document.getElementById('poStepModalFooter').innerHTML = `
        ${!step.isNew ? `<button onclick="poDeleteStep(${step.id})" class="p-3 bg-red-50 text-red-500 rounded-sm hover:bg-red-100 transition-colors"><i data-lucide="trash-2" class="w-5 h-5"></i></button>` : ''}
        <button onclick="poSaveStep()" class="flex-1 bg-[#43342E] text-white py-3 rounded-sm font-bold flex items-center justify-center gap-2">
            <i data-lucide="save" class="w-4 h-4"></i> 保存する
        </button>
    `;
    modal.classList.remove('hidden');
    lucide.createIcons();
}

function poSaveStep() {
    const step = poState.editingStep;
    const data = {
        id: step.id,
        name: document.getElementById('poStepName').value || 'ステップ',
        water: Number(document.getElementById('poStepWater').value) || 0,
        time: Number(document.getElementById('poStepTime').value) || 0,
        description: document.getElementById('poStepDesc').value || ''
    };
    if (step.isNew) {
        poState.steps.push(data);
    } else {
        poState.steps = poState.steps.map(s => s.id === data.id ? data : s);
    }
    poCloseStepModal();
    poRenderBuild();
}

function poDeleteStep(id) {
    poState.steps = poState.steps.filter(s => s.id !== id);
    poCloseStepModal();
    poRenderBuild();
}

function poCloseStepModal() {
    document.getElementById('poStepModal').classList.add('hidden');
    poState.editingStep = null;
}

function poResetToDefault() {
    poState.coffeeGrams = 15;
    poState.ratio = 16;
    poState.steps = [
        { id: 1, name: '蒸らし', water: 30, time: 30, description: '全体にお湯を注ぎガスを抜く' },
        { id: 2, name: 'ステップ1', water: 90, time: 30, description: '' },
        { id: 3, name: 'ステップ2', water: 120, time: 45, description: '' },
    ];
    poRenderBuild();
}

// ─── モーダル開閉 ──────────────────────
const openPourOverModal = () => {
    document.getElementById('pourOverModal').classList.remove('translate-y-full');
    document.body.style.overflow = 'hidden';
    poState.mode = 'build';
    poRenderBuild();
};

const closePourOverModal = () => {
    poResetTimer();
    poState.mode = 'build';
    document.getElementById('pourOverModal').classList.add('translate-y-full');
    document.body.style.overflow = '';
};
