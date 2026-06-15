const { useState, useEffect, useRef, useMemo } = React;

// Recharts components
const {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, BarChart, Bar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  Radar, LineChart, Line, ComposedChart, Cell, ReferenceLine
} = window.Recharts;

/* ==========================================================================
   Engineering Data Constants
   ========================================================================== */
const STRUCT = {
  rc:    { name: 'RC 철근콘크리트', short: 'RC',    unitCost: 180, carbon: 0.38, life: 80, cycle: 12, maintRate: 0.010, safety: 85, seismic: 80, fire: 95, speed: 65, color: '#3B82F6', bg: 'bg-blue-500' },
  steel: { name: 'Steel 철골',      short: 'STEEL', unitCost: 220, carbon: 0.28, life: 70, cycle: 10, maintRate: 0.012, safety: 90, seismic: 95, fire: 70, speed: 85, color: '#F59E0B', bg: 'bg-amber-500' },
  src:   { name: 'SRC 철골RC복합',  short: 'SRC',   unitCost: 240, carbon: 0.33, life: 95, cycle: 15, maintRate: 0.009, safety: 98, seismic: 98, fire: 95, speed: 75, color: '#10B981', bg: 'bg-emerald-500' },
  clt:   { name: 'CLT 목구조',      short: 'CLT',   unitCost: 260, carbon: -0.12, life: 65, cycle: 8, maintRate: 0.015, safety: 80, seismic: 85, fire: 75, speed: 90, color: '#A855F7', bg: 'bg-purple-500' }
};

const USAGE = {
  apartment:  { name: '아파트',   energy: 180, costMult: 0.95, lifeMod: 1.0 },
  school:     { name: '학교',     energy: 140, costMult: 0.90, lifeMod: 0.95 },
  hospital:   { name: '병원',     energy: 280, costMult: 1.25, lifeMod: 1.1 },
  office:     { name: '사무실',   energy: 220, costMult: 1.0,  lifeMod: 1.0 },
  commercial: { name: '상업시설', energy: 240, costMult: 1.15, lifeMod: 1.0 },
  gym:        { name: '체육관',   energy: 190, costMult: 1.10, lifeMod: 0.9 }
};

const SHAPE = {
  rectangular: { name: '직사각형', complex: 1.0,  heat: 1.05 },
  'l-shape':   { name: 'L자형',   complex: 1.15, heat: 1.18 },
  'u-shape':   { name: 'ㄷ자형',  complex: 1.25, heat: 1.28 },
  circular:    { name: '원형',    complex: 1.10, heat: 0.98 },
  tower:       { name: '타워형',  complex: 1.30, heat: 1.12 },
  stepped:     { name: '계단형',  complex: 1.25, heat: 1.20 }
};

const BUDGET = {
  low:    { name: '저예산',   mult: 0.88, qb: -10 },
  medium: { name: '중간예산', mult: 1.0,  qb: 0 },
  high:   { name: '고예산',   mult: 1.20, qb: 12 }
};

const PRIORITY = {
  safety:  { name: '안전성 우선',   icon: 'fa-shield-halved', wSafe: 0.5, wEco: 0.25, wCost: 0.25 },
  eco:     { name: '친환경성 우선', icon: 'fa-leaf',          wSafe: 0.25, wEco: 0.5, wCost: 0.25 },
  economy: { name: '경제성 우선',   icon: 'fa-sack-dollar',   wSafe: 0.2, wEco: 0.2, wCost: 0.6 },
  speed:   { name: '공사기간 우선', icon: 'fa-clock',         wSafe: 0.3, wEco: 0.2, wCost: 0.5 }
};

/* ==========================================================================
   Analysis Engine (LCA/LCC Calculator)
   ========================================================================== */
function analyze(usage, shape, floors, area, budget, selKey, priority) {
  const u = USAGE[usage], s = SHAPE[shape], b = BUDGET[budget], p = PRIORITY[priority];

  const hFactor = floors <= 15 ? 1.0 : floors <= 30 ? 1.15 : 1.35;

  const comp = {};
  Object.keys(STRUCT).forEach(k => {
    const st = STRUCT[k];
    // --- Construction ---
    const unitCost = st.unitCost * u.costMult * b.mult * s.complex * hFactor;
    const initCost = parseFloat(((area * unitCost * 10000) / 100000000).toFixed(1));

    let durBase = { rc: 16 + floors * 0.65, steel: 13 + floors * 0.45, src: 15 + floors * 0.55, clt: 10 + floors * 0.35 }[k];
    const period = Math.round(durBase * s.complex);

    const difficulty = floors > 30 ? '최상 (Extreme)' : floors > 15 ? '상 (High)' : '중 (Medium)';

    // --- Energy/Operation ---
    const thermalMod = { rc: 0.98, steel: 1.06, src: 0.98, clt: 0.95 }[k];
    const annualEnergyM2 = Math.round(u.energy * s.heat * thermalMod);
    const annualEnergyTotal = annualEnergyM2 * area;
    const annualEnergyCost = Math.round((annualEnergyTotal * 160) / 1000000); // 백만원

    // --- Maintenance ---
    const lifespan = Math.round(st.life * u.lifeMod * (1 + b.qb / 100));
    let safety = st.safety + b.qb / 4;
    let seismic = st.seismic + b.qb / 4;
    let fire = st.fire + (k === 'steel' && budget === 'high' ? 10 : 0);
    if (floors > 30 && k === 'rc') safety -= 5;
    if (floors > 30 && k === 'clt') { safety -= 15; seismic -= 10; }
    safety = Math.min(100, Math.round(safety));
    seismic = Math.min(100, Math.round(seismic));
    fire = Math.min(100, Math.round(fire));
    const safetyAvg = Math.round((safety + seismic + fire) / 3);

    const maintCost50 = parseFloat((initCost * st.maintRate * 50).toFixed(1));

    // --- Carbon ---
    const embodied = Math.round((area * st.carbon) / 10);
    const annualOpCarbon = Math.round((annualEnergyTotal * 0.478) / 1000);
    const opCarbon50 = annualOpCarbon * 50;
    const totalCarbon50 = embodied + opCarbon50;

    // --- Eco Score ---
    let ecoScore = { rc: 65, steel: 72, src: 75, clt: 96 }[k];
    if (priority === 'eco') ecoScore += 4;
    ecoScore += b.qb / 3;
    ecoScore = Math.min(100, Math.max(30, Math.round(ecoScore)));

    // --- Cost/Speed sub-scores ---
    const econScore = Math.min(100, Math.max(30, Math.round(100 - (initCost / 150) * 20)));
    const speedScore = Math.min(100, Math.max(30, Math.round(100 - (period / 40) * 30)));

    // --- Overall ---
    let overall = 0;
    if (priority === 'safety')  overall = safetyAvg * 0.45 + ecoScore * 0.25 + econScore * 0.3;
    else if (priority === 'eco') overall = safetyAvg * 0.25 + ecoScore * 0.45 + econScore * 0.3;
    else if (priority === 'economy') overall = safetyAvg * 0.2 + ecoScore * 0.2 + econScore * 0.6;
    else overall = safetyAvg * 0.25 + ecoScore * 0.15 + speedScore * 0.3 + econScore * 0.3;
    overall = Math.min(100, Math.max(40, Math.round(overall)));

    comp[k] = {
      initCost, period, difficulty,
      annualEnergyM2, annualEnergyTotal, annualEnergyCost,
      lifespan, maintCost50,
      safety, seismic, fire, safetyAvg,
      embodied, annualOpCarbon, opCarbon50, totalCarbon50,
      ecoScore, econScore, speedScore, overall,
      color: STRUCT[k].color
    };
  });

  // Recommend best
  let recKey = 'rc', maxScore = -1;
  Object.keys(comp).forEach(k => { if (comp[k].overall > maxScore) { maxScore = comp[k].overall; recKey = k; } });

  // LCC 50-year dataset
  const lccData = [];
  let cum = { rc: 0, steel: 0, src: 0, clt: 0 };
  for (let yr = 0; yr <= 50; yr++) {
    const isInit = yr === 0;
    const isEnd = yr === 50;
    const row = { year: yr };
    Object.keys(comp).forEach(k => {
      const c = comp[k];
      let annual = 0;
      if (isInit) annual = c.initCost;
      else {
        annual += (c.annualEnergyCost * Math.pow(1.02, yr)) / 1000;
        const rr = { rc: 0.05, steel: 0.07, src: 0.04, clt: 0.09 }[k];
        if (yr % STRUCT[k].cycle === 0) annual += c.initCost * rr;
        if (isEnd) annual += c.initCost * 0.07;
      }
      cum[k] += annual;
      row[STRUCT[k].short] = parseFloat(cum[k].toFixed(1));
    });
    // Maint spike for selected
    let spike = 0;
    if (!isInit) {
      spike = comp[selKey].annualEnergyCost / 10;
      const rr2 = { rc: 0.05, steel: 0.07, src: 0.04, clt: 0.09 }[selKey];
      if (yr % STRUCT[selKey].cycle === 0) spike += (comp[selKey].initCost * 1000 * rr2) / 100;
    }
    row.maintSpike = parseFloat(spike.toFixed(1));
    lccData.push(row);
  }

  // Cost waterfall (breakdown of selected structure)
  const sel = comp[selKey];
  const costBreakdown = [
    { name: '구조 골조', value: Math.round(sel.initCost * 0.35 * 10) / 10, fill: '#3B82F6' },
    { name: '기초공사', value: Math.round(sel.initCost * 0.15 * 10) / 10, fill: '#0EA5E9' },
    { name: '외벽/마감', value: Math.round(sel.initCost * 0.20 * 10) / 10, fill: '#6366F1' },
    { name: '기계설비', value: Math.round(sel.initCost * 0.18 * 10) / 10, fill: '#8B5CF6' },
    { name: '전기통신', value: Math.round(sel.initCost * 0.12 * 10) / 10, fill: '#EC4899' },
  ];

  // Radar data
  const radarData = [
    { subject: '구조안전', RC: comp.rc.safety, STEEL: comp.steel.safety, SRC: comp.src.safety, CLT: comp.clt.safety },
    { subject: '내진성능', RC: comp.rc.seismic, STEEL: comp.steel.seismic, SRC: comp.src.seismic, CLT: comp.clt.seismic },
    { subject: '화재안전', RC: comp.rc.fire, STEEL: comp.steel.fire, SRC: comp.src.fire, CLT: comp.clt.fire },
    { subject: '경제성',   RC: comp.rc.econScore, STEEL: comp.steel.econScore, SRC: comp.src.econScore, CLT: comp.clt.econScore },
    { subject: '친환경',   RC: comp.rc.ecoScore, STEEL: comp.steel.ecoScore, SRC: comp.src.ecoScore, CLT: comp.clt.ecoScore },
    { subject: '공사신속', RC: comp.rc.speedScore, STEEL: comp.steel.speedScore, SRC: comp.src.speedScore, CLT: comp.clt.speedScore },
  ];

  // Carbon comparison bar data
  const carbonData = Object.keys(STRUCT).map(k => ({
    name: STRUCT[k].short,
    '내재탄소': comp[k].embodied,
    '운영탄소(50년)': comp[k].opCarbon50,
    fill: STRUCT[k].color
  }));

  // Energy comparison bar data
  const energyData = Object.keys(STRUCT).map(k => ({
    name: STRUCT[k].short,
    'kWh/㎡': comp[k].annualEnergyM2,
    fill: STRUCT[k].color
  }));

  // Maintenance cost trend (for selected structure over 50 years, biennial)
  const maintTrend = lccData
    .filter(d => d.year > 0 && d.year % 2 === 0)
    .map(d => ({ year: `${d.year}년`, 유지관리비: d.maintSpike }));

  // Safety detailed comparison
  const safetyDetail = [
    { name: '구조안전성', RC: comp.rc.safety, STEEL: comp.steel.safety, SRC: comp.src.safety, CLT: comp.clt.safety },
    { name: '내진성능',   RC: comp.rc.seismic, STEEL: comp.steel.seismic, SRC: comp.src.seismic, CLT: comp.clt.seismic },
    { name: '화재저항',   RC: comp.rc.fire, STEEL: comp.steel.fire, SRC: comp.src.fire, CLT: comp.clt.fire },
    { name: '종합안전',   RC: comp.rc.safetyAvg, STEEL: comp.steel.safetyAvg, SRC: comp.src.safetyAvg, CLT: comp.clt.safetyAvg },
  ];

  // Overall score comparison bar
  const overallData = Object.keys(STRUCT).map(k => ({
    name: STRUCT[k].short, '종합적합도': comp[k].overall, fill: STRUCT[k].color
  }));

  // Auto-generate AI Insights text
  const insights = generateInsights(usage, shape, floors, area, budget, selKey, priority, comp, recKey);

  return { comp, recKey, lccData, costBreakdown, radarData, carbonData, energyData, maintTrend, safetyDetail, overallData, insights };
}

/* ==========================================================================
   AI Insight Text Generator
   ========================================================================== */
function generateInsights(usage, shape, floors, area, budget, selKey, priority, comp, recKey) {
  const u = USAGE[usage], s = SHAPE[shape], b = BUDGET[budget], p = PRIORITY[priority];
  const sel = comp[selKey], rec = comp[recKey];
  const isOptimal = selKey === recKey;

  const costDiff50 = (comp.rc.initCost + comp.rc.maintCost50) - (comp[selKey].initCost + comp[selKey].maintCost50);
  const carbonSaved = comp.rc.totalCarbon50 - comp[selKey].totalCarbon50;

  const insights = [];

  // 1. Structural recommendation
  if (!isOptimal) {
    insights.push({
      type: 'warning',
      icon: 'fa-triangle-exclamation',
      title: '최적 구조 불일치 감지',
      body: `현재 선택된 구조(${STRUCT[selKey].name})는 설정된 우선순위(${p.name}) 조건에서 최적안이 아닙니다. 분석 결과 <strong>${STRUCT[recKey].name}</strong>이 종합 적합도 <strong>${rec.overall}점</strong>으로 가장 높습니다. 현재 선택 구조 대비 ${rec.overall - sel.overall}점 차이가 있습니다.`
    });
  } else {
    insights.push({
      type: 'success',
      icon: 'fa-circle-check',
      title: '최적 구조 선택 확인',
      body: `${STRUCT[selKey].name}은 ${p.name} 조건에서 종합 적합도 <strong>${sel.overall}점</strong>으로 4개 구조 중 최우수입니다. 안전성 ${sel.safetyAvg}점, 친환경 ${sel.ecoScore}점, 경제성 ${sel.econScore}점 균형이 탁월합니다.`
    });
  }

  // 2. Budget & cost insight
  const costPerM2 = Math.round((sel.initCost * 100000000) / area / 10000);
  insights.push({
    type: 'info',
    icon: 'fa-chart-line',
    title: '비용 구조 자동 분석',
    body: `${b.name} 조건에서 ${STRUCT[selKey].name}의 예상 공사비는 <strong>${sel.initCost}억 원</strong>(평당 약 ${costPerM2}만원)이며, 50년 누적 유지관리 비용은 <strong>${sel.maintCost50}억 원</strong>으로 산정됩니다. 초기 공사비와 장기 유지비의 합계(50년 총 생애주기 비용)는 <strong>${(sel.initCost + sel.maintCost50).toFixed(1)}억 원</strong>입니다.`
  });

  // 3. Energy/environment insight
  insights.push({
    type: sel.ecoScore >= 75 ? 'success' : 'warning',
    icon: 'fa-leaf',
    title: '환경 영향 자동 평가',
    body: `${STRUCT[selKey].name}의 시공 단계 내재 탄소(Embodied Carbon)는 <strong>${sel.embodied < 0 ? `${Math.abs(sel.embodied).toLocaleString()} tCO₂e (탄소 격리)` : `${sel.embodied.toLocaleString()} tCO₂e`}</strong>이며, 50년 운영 탄소 합산 시 총 <strong>${sel.totalCarbon50.toLocaleString()} tCO₂e</strong>가 발생합니다. ${shape === 'circular' ? '원형 평면은 외벽 면적 대비 체적비가 최적화되어 냉난방 에너지 효율 측면에서 유리합니다.' : s.heat > 1.15 ? `${s.name} 형태는 외벽 면적이 넓어 열손실률이 표준 대비 ${Math.round((s.heat - 1) * 100)}% 높으므로 고성능 단열 설계가 필수입니다.` : '선택된 건물 형태는 비교적 양호한 에너지 효율을 나타냅니다.'}`
  });

  // 4. Safety insight
  const seismicCategory = floors > 30 ? 'D등급 (최고위험도)' : floors > 15 ? 'C등급' : 'B등급';
  insights.push({
    type: sel.safetyAvg >= 85 ? 'success' : 'warning',
    icon: 'fa-shield-halved',
    title: '안전성 자동 분류',
    body: `${floors}층 건물의 내진 설계 카테고리는 <strong>${seismicCategory}</strong>이며 하중계수 ${floors > 30 ? '1.35' : '1.15'}가 적용됩니다. ${STRUCT[selKey].name}의 구조 안전성 ${sel.safety}점, 내진성능 ${sel.seismic}점, 화재저항 ${sel.fire}점으로 종합 안전점수는 <strong>${sel.safetyAvg}점</strong>입니다. ${sel.safetyAvg >= 90 ? '내진성능 특등급 기준을 충족합니다.' : '내진보강 상세설계 검토가 권장됩니다.'}`
  });

  // 5. Construction period
  insights.push({
    type: 'info',
    icon: 'fa-clock-rotate-left',
    title: '공사기간 최적화 분석',
    body: `${STRUCT[selKey].name}의 예상 공사기간은 <strong>${sel.period}개월</strong>(약 ${Math.round(sel.period / 12 * 10) / 10}년)입니다. ${selKey === 'clt' ? '목구조(CLT)는 공장 사전 제작 및 건식 조립 방식으로 타 구조 대비 공기가 가장 짧습니다.' : selKey === 'steel' ? '철골 구조는 모듈형 가설이 가능하여 경제성과 공기 단축을 동시에 달성할 수 있습니다.' : selKey === 'src' ? 'SRC 구조는 철골 가설 후 콘크리트 타설의 2단계 공정으로 시간이 다소 소요되지만 내구성이 탁월합니다.' : 'RC 구조는 현장 타설 특성상 기후 조건에 따른 공기 변동성을 감안하여 여유 공정율을 확보해야 합니다.'}`
  });

  return insights;
}

/* ==========================================================================
   Three.js 3D Building Viewport Component (Secondary Tab)
   ========================================================================== */
function ThreeDViewport({ shape, floors, structure, renderMode }) {
  const containerRef = useRef(null);
  const rendererRef = useRef(null);
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const controlsRef = useRef(null);
  const animFrameRef = useRef(null);
  const buildingRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const w = container.clientWidth || 600, h = container.clientHeight || 400;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070A10);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 1000);
    const d = 14 + floors * 0.35;
    camera.position.set(d, d * 0.75, d);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.shadowMap.enabled = true;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controls.minDistance = 3;
    controls.maxDistance = 200;
    controls.target.set(0, (floors * 0.6) / 2, 0);
    controlsRef.current = controls;

    scene.add(new THREE.GridHelper(60, 60, 0x1E3A5F, 0x0F1F33));
    scene.add(new THREE.AmbientLight(0xffffff, 0.5));
    const dl = new THREE.DirectionalLight(0xffffff, 0.8);
    dl.position.set(30, 50, 20);
    dl.castShadow = true;
    scene.add(dl);
    scene.add(Object.assign(new THREE.DirectionalLight(0x60A5FA, 0.3), { position: new THREE.Vector3(-30, 20, -20) }));

    const bg = new THREE.Group();
    scene.add(bg);
    buildingRef.current = bg;

    const animate = () => {
      animFrameRef.current = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      const nw = container.clientWidth, nh = container.clientHeight || 400;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize);
    return () => { cancelAnimationFrame(animFrameRef.current); window.removeEventListener('resize', onResize); renderer.dispose(); };
  }, []);

  useEffect(() => {
    const bg = buildingRef.current;
    if (!bg) return;
    while (bg.children.length) bg.remove(bg.children[0]);

    const fh = 0.6;
    const FH = floors * fh;
    if (controlsRef.current) controlsRef.current.target.set(0, FH / 2, 0);

    const wcol = structure === 'clt' ? 0x854D0E : 0x64748B;
    const fcol = { rc: 0x475569, steel: 0x0EA5E9, src: 0x10B981, clt: 0x653B08 }[structure];
    const gcol = 0x3B82F6;
    const isWire = renderMode === 'wireframe';
    const showGlass = renderMode === 'full' || renderMode === 'xray';
    const xray = renderMode === 'xray';

    const getShape = (sc) => {
      const sh = new THREE.Shape();
      const w = 4 * sc, d = 4 * sc;
      if (shape === 'rectangular' || shape === 'tower' || shape === 'stepped') {
        sh.moveTo(-w,-d); sh.lineTo(w,-d); sh.lineTo(w,d); sh.lineTo(-w,d); sh.closePath();
      } else if (shape === 'l-shape') {
        sh.moveTo(-w,-d); sh.lineTo(w,-d); sh.lineTo(w,-d/2); sh.lineTo(-w/2,-d/2); sh.lineTo(-w/2,d); sh.lineTo(-w,d); sh.closePath();
      } else if (shape === 'u-shape') {
        sh.moveTo(-w,-d); sh.lineTo(w,-d); sh.lineTo(w,d); sh.lineTo(w/2,d); sh.lineTo(w/2,-d/2); sh.lineTo(-w/2,-d/2); sh.lineTo(-w/2,d); sh.lineTo(-w,d); sh.closePath();
      } else if (shape === 'circular') {
        const seg = 32, r = w;
        for (let i = 0; i < seg; i++) { const t = (i/seg)*Math.PI*2; i===0?sh.moveTo(Math.cos(t)*r, Math.sin(t)*r):sh.lineTo(Math.cos(t)*r, Math.sin(t)*r); }
        sh.closePath();
      }
      return sh;
    };

    for (let f = 0; f < floors; f++) {
      let sc = 1.0;
      if (shape === 'tower') sc = Math.max(0.35, 1.0 - (f / floors) * 0.45);
      else if (shape === 'stepped') sc = Math.max(0.35, 1.0 - Math.floor(f / 5) * 0.12);

      const fy = f * fh;
      const slabMat = new THREE.MeshStandardMaterial({ color: wcol, roughness:0.6, metalness:0.1, transparent:xray, opacity:xray?0.25:1, wireframe:isWire });
      const frameMat = new THREE.MeshStandardMaterial({ color: fcol, roughness:0.3, metalness:0.8, transparent:xray, opacity:xray?0.4:1, wireframe:isWire });
      const glassMat = new THREE.MeshStandardMaterial({ color: gcol, roughness:0.05, metalness:0.9, transparent:true, opacity:xray?0.08:0.2, wireframe:isWire });

      // Slab
      const floorShape = getShape(sc);
      const slabG = new THREE.ExtrudeGeometry(floorShape, { depth: 0.06, bevelEnabled: false });
      slabG.rotateX(-Math.PI/2);
      const slab = new THREE.Mesh(slabG, slabMat);
      slab.position.y = fy;
      bg.add(slab);

      // Core
      if (renderMode !== 'wireframe') {
        const coreG = new THREE.BoxGeometry(1.2*sc, fh, 1.2*sc);
        const core = new THREE.Mesh(coreG, slabMat);
        core.position.set(0, fy + fh/2, 0);
        bg.add(core);
      }

      // Glass facade
      if (showGlass) {
        const glassG = new THREE.ExtrudeGeometry(floorShape, { depth: fh - 0.06, bevelEnabled: false });
        glassG.rotateX(-Math.PI/2);
        const glass = new THREE.Mesh(glassG, glassMat);
        glass.position.y = fy + 0.06;
        bg.add(glass);
      }

      // Columns
      if (renderMode === 'structure' || renderMode === 'xray' || renderMode === 'wireframe') {
        const w4 = 4 * sc, d4 = 4 * sc;
        const cols = shape === 'circular'
          ? Array.from({length:8}, (_,i) => { const t=(i/8)*Math.PI*2; return [Math.cos(t)*(w4-0.3), Math.sin(t)*(w4-0.3)]; })
          : [[-w4+0.2,-d4+0.2],[w4-0.2,-d4+0.2],[-w4+0.2,d4-0.2],[w4-0.2,d4-0.2],[0,-d4+0.2],[0,d4-0.2]];
        cols.forEach(([cx,cz]) => {
          const cg = new THREE.CylinderGeometry(0.07, 0.07, fh-0.06, 8);
          const cm = new THREE.Mesh(cg, frameMat);
          cm.position.set(cx, fy + (fh-0.06)/2 + 0.03, cz);
          bg.add(cm);
        });
      }
    }
  }, [shape, floors, structure, renderMode]);

  const setView = (type) => {
    const c = cameraRef.current, ctrl = controlsRef.current;
    if (!c || !ctrl) return;
    const FH = floors * 0.6, ty = FH/2, d = 14 + floors * 0.35;
    if (type === 'iso') c.position.set(d*1.1, ty + d*0.6, d*1.1);
    else if (type === 'top') c.position.set(0.01, d*1.8, 0);
    else if (type === 'front') c.position.set(0, ty, d*1.6);
    ctrl.target.set(0, ty, 0);
    ctrl.update();
  };

  return (
    <div className="relative w-full h-full">
      <div ref={containerRef} className="w-full h-full"></div>
      {/* View preset controls */}
      <div className="absolute top-3 left-3 flex gap-1.5">
        {[['iso','fa-cube','등각'],['top','fa-map','평면'],['front','fa-border-top-left','정면']].map(([t,ic,lb]) => (
          <button key={t} onClick={() => setView(t)}
            className="flex items-center gap-1 py-1 px-2.5 rounded text-[10px] font-bold bg-bim-dark/90 border border-bim-border text-white hover:bg-bim-accent transition-all">
            <i className={`fa-solid ${ic}`}></i>{lb}
          </button>
        ))}
      </div>
      {/* Info overlay */}
      <div className="absolute bottom-3 right-3 flex gap-3 py-2 px-3 rounded-lg bg-bim-dark/90 border border-bim-border text-xs font-mono">
        <span className="text-bim-textMuted">높이: <strong className="text-bim-accentLight">{(floors*3.3).toFixed(1)}m</strong></span>
        <span className="text-bim-textMuted">그리드: <strong className="text-bim-emerald">6.0m</strong></span>
      </div>
    </div>
  );
}

/* ==========================================================================
   Reusable Sub-components
   ========================================================================== */
function KpiCard({ label, value, unit, icon, color, sub }) {
  return (
    <div className={`flex flex-col gap-1 p-4 rounded-xl border ${color} relative overflow-hidden`}>
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-wider text-bim-textMuted">{label}</span>
        <i className={`fa-solid ${icon} text-sm opacity-50`}></i>
      </div>
      <div className="font-outfit text-xl font-black text-white tracking-tight mt-1">
        {value}<span className="text-xs font-medium text-bim-textMuted ml-1">{unit}</span>
      </div>
      {sub && <div className="text-[10px] text-bim-textMuted mt-0.5">{sub}</div>}
    </div>
  );
}

function ScoreBar({ label, score, color }) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-[11px] text-bim-textMuted w-20 shrink-0">{label}</span>
      <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all duration-700`} style={{ width: `${score}%`, backgroundColor: color }}></div>
      </div>
      <span className="font-mono text-[11px] font-bold text-white w-8 text-right">{score}</span>
    </div>
  );
}

function InsightCard({ insight }) {
  const styles = {
    success: { bg: 'bg-emerald-950/40 border-emerald-800/40', icon: 'text-bim-emerald', title: 'text-emerald-400' },
    warning: { bg: 'bg-amber-950/40 border-amber-800/40', icon: 'text-bim-amber', title: 'text-amber-400' },
    info:    { bg: 'bg-blue-950/40 border-blue-800/40', icon: 'text-bim-accent', title: 'text-blue-400' },
  };
  const s = styles[insight.type] || styles.info;
  return (
    <div className={`p-4 rounded-xl border ${s.bg} flex gap-3`}>
      <i className={`fa-solid ${insight.icon} ${s.icon} text-lg mt-0.5 shrink-0`}></i>
      <div>
        <h4 className={`text-xs font-bold ${s.title} mb-1`}>{insight.title}</h4>
        <p className="text-[11px] text-slate-300 leading-relaxed" dangerouslySetInnerHTML={{ __html: insight.body }}></p>
      </div>
    </div>
  );
}

const CHART_TOOLTIP_STYLE = {
  contentStyle: { backgroundColor: '#0f172a', border: '1px solid rgba(51,65,85,0.5)', borderRadius: 8, fontSize: 11, padding: '8px 12px' },
  itemStyle: { color: '#e2e8f0' },
  labelStyle: { color: '#94a3b8', fontWeight: 600 }
};

/* ==========================================================================
   Main App Component
   ========================================================================== */
function App() {
  const [usage, setUsage] = useState('office');
  const [shape, setShape] = useState('rectangular');
  const [floors, setFloors] = useState(12);
  const [area, setArea] = useState(12000);
  const [budget, setBudget] = useState('medium');
  const [selKey, setSelKey] = useState('src');
  const [priority, setPriority] = useState('safety');
  const [mainTab, setMainTab] = useState('overview'); // overview, cost, env, safety, compare, 3d
  const [renderMode, setRenderMode] = useState('full');

  const data = useMemo(() => analyze(usage, shape, floors, area, budget, selKey, priority),
    [usage, shape, floors, area, budget, selKey, priority]);

  const sel = data.comp[selKey];
  const rec = data.comp[data.recKey];

  const TABS = [
    { id: 'overview', label: '종합 분석', icon: 'fa-gauge-high' },
    { id: 'cost',     label: 'LCC 비용',  icon: 'fa-chart-line' },
    { id: 'env',      label: '환경 분석', icon: 'fa-leaf' },
    { id: 'safety',   label: '안전 분석', icon: 'fa-shield-halved' },
    { id: 'compare',  label: '구조 비교', icon: 'fa-code-compare' },
    { id: '3d',       label: '3D 모델',   icon: 'fa-cube' },
  ];

  return (
    <div className="flex flex-col h-screen w-screen bg-bim-darkest text-gray-100 font-sans overflow-hidden">

      {/* ── HEADER ── */}
      <header className="h-[58px] bg-bim-dark border-b border-bim-border flex items-center justify-between px-6 z-10 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-bim-accent to-indigo-600 flex items-center justify-center shadow-glow-blue">
            <i className="fa-solid fa-chart-gantt text-white text-base"></i>
          </div>
          <div>
            <h1 className="font-outfit text-lg font-black tracking-tight text-white">
              Arch<span className="text-bim-accent">LCA</span>
              <span className="text-[9px] ml-2 font-mono border border-bim-accent/30 text-bim-accent px-1.5 py-0.5 rounded bg-bim-accent/10">Analysis Engine v2.0</span>
            </h1>
            <p className="text-[9px] font-outfit uppercase tracking-[0.2em] text-bim-textMuted">AI-Automated Building Life Cycle Analysis & Decision Platform</p>
          </div>
        </div>

        {/* Live analysis indicators */}
        <div className="hidden lg:flex items-center gap-4 text-[11px] font-mono">
          <div className="flex items-center gap-1.5 px-3 py-1 rounded bg-bim-dark border border-bim-border">
            <span className="w-1.5 h-1.5 rounded-full bg-bim-emerald animate-ping shrink-0"></span>
            <span className="text-bim-textMuted">AUTO CALC:</span>
            <span className="text-bim-emerald font-bold">ACTIVE</span>
          </div>
          <div className="px-3 py-1 rounded bg-bim-dark border border-bim-border">
            <span className="text-bim-textMuted">추천 구조: </span>
            <span className="font-bold" style={{ color: STRUCT[data.recKey].color }}>{STRUCT[data.recKey].short}</span>
          </div>
          <div className="px-3 py-1 rounded bg-bim-dark border border-bim-border">
            <span className="text-bim-textMuted">적합도: </span>
            <span className="text-white font-bold">{sel.overall}점 / 100점</span>
          </div>
          <div className="px-3 py-1 rounded bg-bim-dark border border-bim-border">
            <span className="text-bim-textMuted">연산 항목: </span>
            <span className="text-bim-amber font-bold">127개 지표</span>
          </div>
        </div>

        <button onClick={() => window.print()}
          className="flex items-center gap-2 py-1.5 px-4 rounded-lg bg-bim-accent hover:bg-blue-600 active:scale-95 text-white font-bold text-xs tracking-wide transition-all shadow-glow-blue">
          <i className="fa-solid fa-file-export"></i> 분석 보고서 내보내기
        </button>
      </header>

      {/* ── MAIN BODY ── */}
      <div className="flex flex-1 min-h-0 overflow-hidden">

        {/* ── LEFT SIDEBAR: INPUTS ── */}
        <aside className="w-[280px] bg-bim-dark border-r border-bim-border flex flex-col shrink-0 overflow-y-auto">
          <div className="px-4 py-3 border-b border-bim-border bg-slate-900/30">
            <h2 className="text-xs font-bold text-white flex items-center gap-2">
              <i className="fa-solid fa-sliders text-bim-accent"></i>분석 파라미터 설정
            </h2>
            <p className="text-[10px] text-bim-textMuted mt-0.5">값 변경 시 전체 분석 자동 재계산</p>
          </div>

          <div className="p-4 flex flex-col gap-4">
            {/* 건물 용도 */}
            <div>
              <label className="block text-[11px] font-bold text-white mb-1.5 flex items-center gap-1.5">
                <i className="fa-solid fa-building text-bim-accent"></i>건물 용도
              </label>
              <select value={usage} onChange={e => setUsage(e.target.value)}
                className="w-full bg-slate-800 border border-bim-border rounded-lg py-2 px-3 text-xs text-white focus:outline-none focus:border-bim-accent">
                {Object.keys(USAGE).map(k => <option key={k} value={k}>{USAGE[k].name}</option>)}
              </select>
            </div>

            {/* 건물 형태 */}
            <div>
              <label className="block text-[11px] font-bold text-white mb-1.5 flex items-center gap-1.5">
                <i className="fa-solid fa-shapes text-bim-accent"></i>건물 형태
              </label>
              <div className="grid grid-cols-3 gap-1">
                {Object.keys(SHAPE).map(k => (
                  <button key={k} onClick={() => setShape(k)}
                    className={`py-2 px-1 rounded border text-[10px] font-semibold text-center transition-all ${shape===k ? 'border-bim-accent bg-bim-accent/10 text-bim-accentLight' : 'border-bim-border bg-slate-800/60 text-bim-textMuted hover:border-slate-500'}`}>
                    {SHAPE[k].name}
                  </button>
                ))}
              </div>
            </div>

            {/* 층수 */}
            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="text-[11px] font-bold text-white flex items-center gap-1.5">
                  <i className="fa-solid fa-layer-group text-bim-accent"></i>층수
                </label>
                <span className="font-mono text-xs font-bold text-bim-accentLight bg-bim-accent/10 px-2 py-0.5 rounded border border-bim-accent/30">{floors}층</span>
              </div>
              <input type="range" min="1" max="50" value={floors} onChange={e => setFloors(+e.target.value)} className="w-full" />
              <div className="flex justify-between text-[9px] text-bim-textMuted mt-0.5">
                <span>1층</span><span>25층</span><span>50층</span>
              </div>
            </div>

            {/* 연면적 */}
            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="text-[11px] font-bold text-white flex items-center gap-1.5">
                  <i className="fa-solid fa-maximize text-bim-accent"></i>연면적
                </label>
                <span className="font-mono text-[10px] font-bold text-bim-emerald bg-bim-emerald/10 px-2 py-0.5 rounded border border-bim-emerald/30">{area.toLocaleString()}㎡</span>
              </div>
              <input type="range" min="1000" max="50000" step="500" value={area} onChange={e => setArea(+e.target.value)} className="w-full" />
              <div className="flex justify-between text-[9px] text-bim-textMuted mt-0.5">
                <span>1,000㎡</span><span>25,000㎡</span><span>50,000㎡</span>
              </div>
            </div>

            {/* 예산 */}
            <div>
              <label className="block text-[11px] font-bold text-white mb-1.5 flex items-center gap-1.5">
                <i className="fa-solid fa-wallet text-bim-accent"></i>프로젝트 예산
              </label>
              <div className="grid grid-cols-3 gap-1">
                {Object.keys(BUDGET).map(k => (
                  <button key={k} onClick={() => setBudget(k)}
                    className={`py-2 rounded border text-[10px] font-bold transition-all ${budget===k ? 'border-bim-amber bg-bim-amber/10 text-bim-amber' : 'border-bim-border bg-slate-800/60 text-bim-textMuted hover:border-slate-500'}`}>
                    {BUDGET[k].name}
                  </button>
                ))}
              </div>
            </div>

            {/* 구조 형식 */}
            <div>
              <label className="block text-[11px] font-bold text-white mb-1.5 flex items-center gap-1.5">
                <i className="fa-solid fa-circle-nodes text-bim-accent"></i>분석 대상 구조
              </label>
              <div className="flex flex-col gap-1">
                {Object.keys(STRUCT).map(k => (
                  <button key={k} onClick={() => setSelKey(k)}
                    className={`flex items-center gap-2.5 py-2 px-3 rounded border text-[11px] font-semibold transition-all ${selKey===k ? 'border-opacity-60 text-white' : 'border-bim-border bg-slate-800/40 text-bim-textMuted hover:border-slate-500'}`}
                    style={selKey===k ? { borderColor: STRUCT[k].color, backgroundColor: STRUCT[k].color + '20' } : {}}>
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: STRUCT[k].color }}></span>
                    {STRUCT[k].name}
                    {data.recKey === k && <span className="ml-auto text-[9px] bg-bim-accent/20 text-bim-accent px-1.5 py-0.5 rounded font-bold">추천</span>}
                  </button>
                ))}
              </div>
            </div>

            {/* 우선 고려 요소 */}
            <div>
              <label className="block text-[11px] font-bold text-white mb-1.5 flex items-center gap-1.5">
                <i className="fa-solid fa-bullseye text-bim-accent"></i>분석 우선순위
              </label>
              <div className="grid grid-cols-2 gap-1">
                {Object.keys(PRIORITY).map(k => (
                  <button key={k} onClick={() => setPriority(k)}
                    className={`flex items-center justify-center gap-1 py-2 px-1 rounded border text-[10px] font-bold transition-all ${priority===k ? 'border-bim-accent bg-bim-accent/15 text-bim-accentLight' : 'border-bim-border bg-slate-800/60 text-bim-textMuted hover:border-slate-500'}`}>
                    <i className={`fa-solid ${PRIORITY[k].icon}`}></i>
                    {PRIORITY[k].name.split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>

            {/* Auto Analysis Status */}
            <div className="mt-1 p-3 rounded-xl bg-bim-emerald/5 border border-bim-emerald/20 font-mono">
              <div className="flex items-center gap-2 text-[10px] text-bim-emerald font-bold mb-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-bim-emerald animate-ping"></span>
                자동 분석 상태
              </div>
              <div className="text-[10px] text-bim-textMuted leading-relaxed space-y-0.5">
                <div>✓ LCC 50년 비용 계산 완료</div>
                <div>✓ 탄소 배출 LCA 완료</div>
                <div>✓ 4구조 안전성 평가 완료</div>
                <div>✓ AI 인사이트 생성 완료</div>
                <div className="text-bim-amber">→ 입력 변경 시 즉시 재계산</div>
              </div>
            </div>
          </div>
        </aside>

        {/* ── RIGHT MAIN CONTENT AREA ── */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">

          {/* KPI Summary Bar */}
          <div className="grid grid-cols-6 gap-3 p-4 border-b border-bim-border bg-bim-dark/50 shrink-0">
            <KpiCard label="예상 공사비" value={sel.initCost} unit="억원" icon="fa-building-columns" color="border-bim-accent/30 bg-bim-accent/5" sub={`${Math.round((sel.initCost*100000000)/area/10000)}만원/평`} />
            <KpiCard label="공사 기간" value={sel.period} unit="개월" icon="fa-calendar-days" color="border-emerald-500/30 bg-emerald-500/5" sub={`약 ${(sel.period/12).toFixed(1)}년`} />
            <KpiCard label="50년 유지관리비" value={sel.maintCost50} unit="억원" icon="fa-wrench" color="border-purple-500/30 bg-purple-500/5" sub="인플레이션 미반영" />
            <KpiCard label="건물 설계 수명" value={sel.lifespan} unit="년" icon="fa-hourglass-half" color="border-amber-500/30 bg-amber-500/5" sub={`보수 주기 ${sel.period < 50 ? STRUCT[selKey].cycle : STRUCT[selKey].cycle}년`} />
            <KpiCard label="종합 적합도" value={sel.overall} unit="점" icon="fa-star" color="border-bim-accent/30 bg-bim-accent/5" sub={`추천 ${STRUCT[data.recKey].short}: ${rec.overall}점`} />
            <KpiCard label="50년 탄소 배출" value={sel.totalCarbon50.toLocaleString()} unit="tCO₂" icon="fa-cloud" color={`${sel.ecoScore>=75 ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-rose-500/30 bg-rose-500/5'}`} sub={`친환경 ${sel.ecoScore}점`} />
          </div>

          {/* Main Tab Bar */}
          <div className="flex border-b border-bim-border bg-bim-dark/30 shrink-0">
            {TABS.map(tab => (
              <button key={tab.id} onClick={() => setMainTab(tab.id)}
                className={`flex items-center gap-2 py-3 px-5 text-xs font-bold border-b-2 transition-all ${mainTab===tab.id ? 'border-bim-accent text-bim-accentLight bg-bim-accent/5' : 'border-transparent text-bim-textMuted hover:text-white hover:bg-slate-800/30'}`}>
                <i className={`fa-solid ${tab.icon}`}></i>{tab.label}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <div className="flex-1 overflow-y-auto bg-[#070A10]">

            {/* ── TAB: 종합 분석 OVERVIEW ── */}
            {mainTab === 'overview' && (
              <div className="p-5 flex flex-col gap-5">

                {/* Top row: Recommendation Summary + Overall Score Chart */}
                <div className="grid grid-cols-3 gap-4">

                  {/* Recommendation box */}
                  <div className="col-span-1 flex flex-col gap-3">
                    <div className="p-5 rounded-2xl border border-bim-border bg-bim-dark/60 backdrop-blur flex flex-col gap-4">
                      <div>
                        <p className="text-[10px] text-bim-accent font-bold uppercase tracking-widest">AI 자동 추천 구조</p>
                        <h3 className="text-lg font-black text-white mt-1" style={{color: STRUCT[data.recKey].color}}>{STRUCT[data.recKey].name}</h3>
                        <p className="text-[11px] text-bim-textMuted mt-1">종합 적합도 <strong className="text-white">{rec.overall}점</strong> — {PRIORITY[priority].name} 기준</p>
                      </div>
                      {/* Score bars for selected structure */}
                      <div className="flex flex-col gap-2">
                        <ScoreBar label="구조 안전성" score={sel.safety} color={STRUCT[selKey].color} />
                        <ScoreBar label="내진 성능" score={sel.seismic} color={STRUCT[selKey].color} />
                        <ScoreBar label="화재 안전" score={sel.fire} color={STRUCT[selKey].color} />
                        <ScoreBar label="친환경성" score={sel.ecoScore} color={STRUCT[selKey].color} />
                        <ScoreBar label="경제성" score={sel.econScore} color={STRUCT[selKey].color} />
                        <ScoreBar label="공사신속" score={sel.speedScore} color={STRUCT[selKey].color} />
                      </div>
                    </div>
                  </div>

                  {/* Overall Score Bar Chart */}
                  <div className="col-span-1 p-4 rounded-2xl border border-bim-border bg-bim-dark/60 flex flex-col gap-2">
                    <p className="text-[11px] font-bold text-white flex items-center gap-1.5">
                      <i className="fa-solid fa-ranking-star text-bim-accent"></i>4개 구조 종합 적합도 비교
                    </p>
                    <div className="flex-1 min-h-0" style={{height: 200}}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.overallData} margin={{top:5,right:10,left:-20,bottom:0}}>
                          <CartesianGrid strokeDasharray="2 2" stroke="rgba(255,255,255,0.04)" />
                          <XAxis dataKey="name" stroke="#475569" fontSize={11} tick={{fill:'#94a3b8'}} />
                          <YAxis stroke="#475569" fontSize={9} domain={[0,100]} />
                          <Tooltip {...CHART_TOOLTIP_STYLE} />
                          <Bar dataKey="종합적합도" radius={[5,5,0,0]}>
                            {data.overallData.map((e,i) => <Cell key={i} fill={e.fill} />)}
                          </Bar>
                          <ReferenceLine y={sel.overall} stroke={STRUCT[selKey].color} strokeDasharray="4 2" label={{value:'현재',fill:STRUCT[selKey].color,fontSize:10}} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Cost breakdown bar */}
                  <div className="col-span-1 p-4 rounded-2xl border border-bim-border bg-bim-dark/60 flex flex-col gap-2">
                    <p className="text-[11px] font-bold text-white flex items-center gap-1.5">
                      <i className="fa-solid fa-chart-pie text-bim-amber"></i>공사비 항목별 분해 ({STRUCT[selKey].short})
                    </p>
                    <div className="flex-1 min-h-0" style={{height: 200}}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.costBreakdown} layout="vertical" margin={{top:0,right:10,left:50,bottom:0}}>
                          <CartesianGrid strokeDasharray="2 2" stroke="rgba(255,255,255,0.04)" horizontal={false} />
                          <XAxis type="number" stroke="#475569" fontSize={9} />
                          <YAxis type="category" dataKey="name" stroke="#475569" fontSize={10} tick={{fill:'#94a3b8'}} width={55} />
                          <Tooltip {...CHART_TOOLTIP_STYLE} formatter={v => [`${v}억원`]} />
                          <Bar dataKey="value" radius={[0,4,4,0]} name="공사비">
                            {data.costBreakdown.map((e,i) => <Cell key={i} fill={e.fill} />)}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                {/* AI Insights Section */}
                <div>
                  <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-md bg-bim-accent/20 border border-bim-accent/40 flex items-center justify-center">
                      <i className="fa-solid fa-robot text-bim-accent text-xs"></i>
                    </span>
                    AI 자동 생성 인사이트 <span className="text-[10px] font-normal text-bim-textMuted ml-1">— 입력 파라미터 기반 실시간 분석</span>
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    {data.insights.map((ins, i) => <InsightCard key={i} insight={ins} />)}
                  </div>
                </div>

              </div>
            )}

            {/* ── TAB: LCC 비용 ── */}
            {mainTab === 'cost' && (
              <div className="p-5 flex flex-col gap-5">
                <div className="grid grid-cols-3 gap-3 text-center">
                  {[
                    { label: '초기 공사비', val: `${sel.initCost}억`, sub: `공사기간 ${sel.period}개월`, color: 'text-bim-accentLight' },
                    { label: '50년 유지관리비', val: `${sel.maintCost50}억`, sub: `보수 주기 매 ${STRUCT[selKey].cycle}년`, color: 'text-bim-purple' },
                    { label: '50년 총 LCC', val: `${(sel.initCost + sel.maintCost50 + sel.annualEnergyCost * 50 / 1000).toFixed(1)}억`, sub: '에너지 비용 포함', color: 'text-bim-amber' },
                  ].map((c,i) => (
                    <div key={i} className="p-4 rounded-xl bg-bim-dark/60 border border-bim-border">
                      <p className="text-[10px] text-bim-textMuted font-medium">{c.label}</p>
                      <p className={`text-2xl font-black font-outfit mt-1 ${c.color}`}>{c.val}</p>
                      <p className="text-[10px] text-bim-textMuted mt-0.5">{c.sub}</p>
                    </div>
                  ))}
                </div>

                {/* 50년 누적 LCC 추이 */}
                <div className="p-4 rounded-2xl bg-bim-dark/60 border border-bim-border">
                  <p className="text-xs font-bold text-white mb-3 flex items-center gap-2">
                    <i className="fa-solid fa-arrow-trend-up text-bim-accent"></i>4개 구조 50년 총 생애주기 비용(LCC) 누적 추이 (억 원)
                  </p>
                  <div style={{height: 220}}>
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={data.lccData} margin={{top:5,right:20,left:-10,bottom:0}}>
                        <defs>
                          {Object.keys(STRUCT).map(k => (
                            <linearGradient key={k} id={`grad-${k}`} x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor={STRUCT[k].color} stopOpacity={0.3} />
                              <stop offset="95%" stopColor={STRUCT[k].color} stopOpacity={0.03} />
                            </linearGradient>
                          ))}
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                        <XAxis dataKey="year" stroke="#475569" fontSize={10} label={{value:'경과 연도',position:'insideBottom',offset:-2,fill:'#475569',fontSize:10}} />
                        <YAxis stroke="#475569" fontSize={10} label={{value:'억원',angle:-90,position:'insideLeft',fill:'#475569',fontSize:10}} />
                        <Tooltip {...CHART_TOOLTIP_STYLE} formatter={v => [`${v}억원`]} />
                        <Legend wrapperStyle={{fontSize:11,paddingTop:8}} />
                        {Object.keys(STRUCT).map(k => (
                          <Area key={k} type="monotone" dataKey={STRUCT[k].short}
                            stroke={STRUCT[k].color} strokeWidth={selKey===k?2.5:1.5}
                            fill={`url(#grad-${k})`} dot={false}
                            strokeDasharray={selKey===k?undefined:'4 2'} />
                        ))}
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* 유지관리 비용 스파이크 차트 */}
                <div className="p-4 rounded-2xl bg-bim-dark/60 border border-bim-border">
                  <p className="text-xs font-bold text-white mb-3 flex items-center gap-2">
                    <i className="fa-solid fa-chart-column text-bim-purple"></i>
                    {STRUCT[selKey].short} — 연도별 유지관리·에너지 비용 추이 (주요 보수 주기 포함, 천만원)
                  </p>
                  <div style={{height: 180}}>
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={data.maintTrend} margin={{top:5,right:20,left:-10,bottom:5}}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                        <XAxis dataKey="year" stroke="#475569" fontSize={9} />
                        <YAxis stroke="#475569" fontSize={9} />
                        <Tooltip {...CHART_TOOLTIP_STYLE} formatter={v => [`${v}천만원`]} />
                        <Bar dataKey="유지관리비" fill={STRUCT[selKey].color} radius={[3,3,0,0]} opacity={0.85} />
                        <Line dataKey="유지관리비" type="monotone" stroke="#fff" strokeWidth={1} dot={false} opacity={0.3} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            )}

            {/* ── TAB: 환경 분석 ── */}
            {mainTab === 'env' && (
              <div className="p-5 flex flex-col gap-5">
                <div className="grid grid-cols-4 gap-3">
                  {[
                    { label: '내재 탄소(Embodied)', val: `${sel.embodied < 0 ? '-' : ''}${Math.abs(sel.embodied).toLocaleString()}`, unit: 'tCO₂e', color: sel.embodied < 0 ? 'text-bim-emerald' : 'text-bim-rose' },
                    { label: '연간 운영 탄소', val: sel.annualOpCarbon.toLocaleString(), unit: 'tCO₂e/년', color: 'text-white' },
                    { label: '50년 운영 탄소', val: sel.opCarbon50.toLocaleString(), unit: 'tCO₂e', color: 'text-bim-amber' },
                    { label: '친환경 적합도', val: sel.ecoScore, unit: '점/100', color: sel.ecoScore>=80?'text-bim-emerald':'text-bim-amber' },
                  ].map((c,i) => (
                    <div key={i} className="p-4 rounded-xl bg-bim-dark/60 border border-bim-border text-center">
                      <p className="text-[10px] text-bim-textMuted font-medium">{c.label}</p>
                      <p className={`text-xl font-black font-outfit mt-1 ${c.color}`}>{c.val}</p>
                      <p className="text-[10px] text-bim-textMuted mt-0.5">{c.unit}</p>
                    </div>
                  ))}
                </div>

                {/* Carbon comparison stacked bar */}
                <div className="p-4 rounded-2xl bg-bim-dark/60 border border-bim-border">
                  <p className="text-xs font-bold text-white mb-3 flex items-center gap-2">
                    <i className="fa-solid fa-smog text-bim-amber"></i>구조별 탄소 배출량 비교 (내재 탄소 + 50년 운영 탄소, tCO₂e)
                  </p>
                  <div style={{height: 220}}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.carbonData} margin={{top:5,right:20,left:-5,bottom:0}}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                        <XAxis dataKey="name" stroke="#475569" fontSize={11} tick={{fill:'#94a3b8'}} />
                        <YAxis stroke="#475569" fontSize={9} />
                        <Tooltip {...CHART_TOOLTIP_STYLE} formatter={v => [`${v.toLocaleString()} tCO₂e`]} />
                        <Legend wrapperStyle={{fontSize:11}} />
                        <Bar dataKey="내재탄소" stackId="a" fill="#6366F1" radius={[0,0,0,0]} />
                        <Bar dataKey="운영탄소(50년)" stackId="a" fill="#0EA5E9" radius={[5,5,0,0]} />
                        <ReferenceLine y={0} stroke="#475569" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Energy efficiency comparison */}
                <div className="p-4 rounded-2xl bg-bim-dark/60 border border-bim-border">
                  <p className="text-xs font-bold text-white mb-3 flex items-center gap-2">
                    <i className="fa-solid fa-bolt text-bim-emerald"></i>구조별 연간 단위 에너지 사용량 비교 (kWh/㎡·년) — 낮을수록 우수
                  </p>
                  <div style={{height: 160}}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.energyData} margin={{top:5,right:20,left:-5,bottom:0}}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                        <XAxis dataKey="name" stroke="#475569" fontSize={11} tick={{fill:'#94a3b8'}} />
                        <YAxis stroke="#475569" fontSize={9} />
                        <Tooltip {...CHART_TOOLTIP_STYLE} formatter={v => [`${v} kWh/㎡`]} />
                        <Bar dataKey="kWh/㎡" radius={[5,5,0,0]}>
                          {data.energyData.map((e,i) => <Cell key={i} fill={e.fill} />)}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Eco action items */}
                <div className="p-4 rounded-2xl bg-bim-dark/60 border border-bim-emerald/20">
                  <p className="text-xs font-bold text-bim-emerald mb-3 flex items-center gap-2">
                    <i className="fa-solid fa-seedling"></i>자동 생성 — 탄소 절감 실행 로드맵
                  </p>
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-bim-textMuted">
                    {[
                      '시공 단계: 저탄소 시멘트 배합(플라이애시 30% 이상) 적용으로 Embodied 탄소 최대 20% 절감.',
                      '운영 단계: 에너지 등급 1등급 달성을 위한 BEMS(빌딩 에너지 관리시스템) 도입 권장.',
                      '외피 성능: 외단열 시스템(EIFS) + 삼중유리 창호 채택으로 냉난방 부하 30% 이상 감축.',
                      '신재생 에너지: 옥상 태양광(BIPV) 연계로 연간 전력 자급률 15~25% 달성 가능.',
                      '해체 단계: 구조재 95% 이상 재활용 가능한 분리 구조 설계(Design for Disassembly) 적용.',
                      `${selKey === 'clt' ? '목구조(CLT)는 탄소 저장 효과로 50년 생애주기 내 탄소 중립에 가장 근접합니다.' : '그린 리모델링 20년 주기 계획을 수립하여 운영 효율을 지속 개선합니다.'}`
                    ].map((txt, i) => (
                      <div key={i} className="flex gap-2 p-2.5 rounded-lg bg-emerald-950/30 border border-emerald-800/20">
                        <span className="text-bim-emerald shrink-0">✓</span>
                        <span>{txt}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ── TAB: 안전 분석 ── */}
            {mainTab === 'safety' && (
              <div className="p-5 flex flex-col gap-5">
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { label: '구조 안전성', val: sel.safety, icon: 'fa-building-shield', desc: '수직/수평 하중 저항 성능', color: '#3B82F6' },
                    { label: '내진 성능', val: sel.seismic, icon: 'fa-wave-square', desc: `내진 설계 등급: ${floors>30?'D (최고)':floors>15?'C':'B'}`, color: '#10B981' },
                    { label: '화재 저항', val: sel.fire, icon: 'fa-fire-flame-curved', desc: '내화 시간: ' + (sel.fire >= 90 ? '2시간 이상' : '1시간'), color: '#F59E0B' },
                  ].map((c,i) => (
                    <div key={i} className="p-5 rounded-2xl bg-bim-dark/60 border border-bim-border">
                      <div className="flex items-center gap-3 mb-4">
                        <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ backgroundColor: c.color + '20', border: `1px solid ${c.color}40` }}>
                          <i className={`fa-solid ${c.icon} text-base`} style={{ color: c.color }}></i>
                        </div>
                        <div>
                          <p className="text-[10px] text-bim-textMuted font-medium">{c.label}</p>
                          <p className="text-2xl font-black font-outfit text-white">{c.val}<span className="text-sm font-normal text-bim-textMuted">/100</span></p>
                        </div>
                      </div>
                      <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${c.val}%`, backgroundColor: c.color }}></div>
                      </div>
                      <p className="text-[10px] text-bim-textMuted mt-2">{c.desc}</p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-4">
                  {/* Radar chart */}
                  <div className="p-4 rounded-2xl bg-bim-dark/60 border border-bim-border">
                    <p className="text-xs font-bold text-white mb-2 flex items-center gap-2">
                      <i className="fa-solid fa-chart-radar text-bim-accent"></i>4개 구조 종합 성능 레이더
                    </p>
                    <div style={{height: 260}}>
                      <ResponsiveContainer width="100%" height="100%">
                        <RadarChart cx="50%" cy="50%" outerRadius="75%" data={data.radarData}>
                          <PolarGrid stroke="rgba(255,255,255,0.07)" />
                          <PolarAngleAxis dataKey="subject" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                          {Object.keys(STRUCT).map(k => (
                            <Radar key={k} name={STRUCT[k].short} dataKey={STRUCT[k].short}
                              stroke={STRUCT[k].color} fill={STRUCT[k].color} fillOpacity={selKey===k?0.18:0.06}
                              strokeWidth={selKey===k?2:1} />
                          ))}
                          <Legend iconSize={8} wrapperStyle={{fontSize:10}} />
                        </RadarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Detailed safety comparison bar */}
                  <div className="p-4 rounded-2xl bg-bim-dark/60 border border-bim-border">
                    <p className="text-xs font-bold text-white mb-2 flex items-center gap-2">
                      <i className="fa-solid fa-bars-staggered text-bim-emerald"></i>항목별 안전성 비교 (4개 구조, 100점)
                    </p>
                    <div style={{height: 260}}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.safetyDetail} layout="vertical" margin={{top:5,right:15,left:45,bottom:5}}>
                          <CartesianGrid strokeDasharray="2 2" stroke="rgba(255,255,255,0.05)" horizontal={false} />
                          <XAxis type="number" domain={[0,100]} stroke="#475569" fontSize={9} />
                          <YAxis type="category" dataKey="name" stroke="#475569" fontSize={10} tick={{fill:'#94a3b8'}} width={50} />
                          <Tooltip {...CHART_TOOLTIP_STYLE} />
                          <Legend wrapperStyle={{fontSize:10}} />
                          {Object.keys(STRUCT).map(k => (
                            <Bar key={k} dataKey={STRUCT[k].short} fill={STRUCT[k].color} radius={[0,3,3,0]} opacity={selKey===k?1:0.5} />
                          ))}
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                {/* Auto safety recommendations */}
                <div className="p-4 rounded-2xl bg-bim-dark/60 border border-bim-border">
                  <p className="text-xs font-bold text-white mb-3 flex items-center gap-2">
                    <i className="fa-solid fa-robot text-bim-accent"></i>자동 생성 — 안전 설계 강화 체크리스트
                  </p>
                  <div className="grid grid-cols-3 gap-2 text-[11px]">
                    {[
                      { tag: '기초', txt: `${floors}층 자중을 지탱하는 ${floors>20?'현장타설 콘크리트 말뚝(RCD) + 복합 매트 기초':'PHC 말뚝 + 온통 기초'} 적용 필수.`, ok: true },
                      { tag: '내진', txt: `세이프티 등급 ${floors>30?'D':'C'} 적용. 횡력 저항 시스템으로 ${selKey==='rc'||selKey==='src'?'전단벽(Shear Wall)':'모멘트 골조(SMRF)'} 배치.`, ok: true },
                      { tag: '화재', txt: `${selKey==='steel'?'강재 내화피복(2시간 기준) 스프레이 도장 필수 시공. 스프링클러 전층 배치.':'내화성능이 콘크리트에 내재되어 있으나 방화구획 및 비상계단 법정 기준 준수 필요.'}`, ok: sel.fire >= 85 },
                      { tag: '풍하중', txt: `${floors}층 기준 기본 풍속 Vb = 26m/s 적용. ${shape==='tower'||shape==='rectangular'?'박스형 평면의 풍압 집중 방지를 위한 모서리 R처리 권장.':'복잡한 평면은 풍동실험을 통한 정밀 하중 분석을 권장합니다.'}`, ok: floors <= 25 },
                      { tag: '피로', txt: '상업·업무 용도 동적 하중에 대한 슬래브 진동 제어 설계 및 피로 강도 검토 수행.', ok: true },
                      { tag: '모니터링', txt: `고층 ${floors>15?'(15층 초과) 실시간 구조 건전성 모니터링(SHM) 시스템 도입을 권고합니다.':'(저층) 정기 점검 주기 매 5년으로 설정합니다.'}`, ok: true },
                    ].map((c,i) => (
                      <div key={i} className={`p-3 rounded-xl border text-bim-textMuted leading-relaxed ${c.ok?'border-emerald-800/25 bg-emerald-950/20':'border-amber-800/25 bg-amber-950/20'}`}>
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded mr-1.5 ${c.ok?'bg-emerald-900/60 text-emerald-400':'bg-amber-900/60 text-amber-400'}`}>{c.tag}</span>
                        {c.txt}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ── TAB: 구조 비교 ── */}
            {mainTab === 'compare' && (
              <div className="p-5 flex flex-col gap-5">
                {/* Full comparison table */}
                <div className="rounded-2xl border border-bim-border overflow-hidden">
                  <div className="px-5 py-3 bg-bim-dark/80 border-b border-bim-border">
                    <p className="text-xs font-bold text-white flex items-center gap-2">
                      <i className="fa-solid fa-table text-bim-accent"></i>
                      4개 구조 형식 전항목 정밀 비교 — 연면적 {area.toLocaleString()}㎡ · {floors}층 · {BUDGET[budget].name} 기준 자동 산출
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-slate-900/60 border-b border-bim-border">
                          <th className="py-3 px-4 text-left text-bim-textMuted font-bold w-40">분석 항목</th>
                          {Object.keys(STRUCT).map(k => (
                            <th key={k} className="py-3 px-4 text-center font-bold" style={{ color: STRUCT[k].color }}>
                              {STRUCT[k].name}
                              {data.recKey === k && <span className="ml-1.5 text-[9px] bg-bim-accent/20 text-bim-accent px-1 py-0.5 rounded">추천</span>}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-bim-border/30">
                        {[
                          { label: '예상 공사비', vals: k => `${data.comp[k].initCost}억원`, best: k => Object.keys(STRUCT).every(k2 => data.comp[k2].initCost >= data.comp[k].initCost) },
                          { label: '예상 공사기간', vals: k => `${data.comp[k].period}개월`, best: k => Object.keys(STRUCT).every(k2 => data.comp[k2].period >= data.comp[k].period) },
                          { label: '시공 난이도', vals: k => data.comp[k].difficulty, best: k => false },
                          { label: '연간 에너지', vals: k => `${data.comp[k].annualEnergyM2} kWh/㎡`, best: k => Object.keys(STRUCT).every(k2 => data.comp[k2].annualEnergyM2 >= data.comp[k].annualEnergyM2) },
                          { label: '연간 에너지비', vals: k => `${data.comp[k].annualEnergyCost}백만원`, best: k => Object.keys(STRUCT).every(k2 => data.comp[k2].annualEnergyCost >= data.comp[k].annualEnergyCost) },
                          { label: '건물 설계수명', vals: k => `${data.comp[k].lifespan}년`, best: k => Object.keys(STRUCT).every(k2 => data.comp[k2].lifespan <= data.comp[k].lifespan) },
                          { label: '보수 주기', vals: k => `매 ${STRUCT[k].cycle}년`, best: k => false },
                          { label: '50년 유지관리비', vals: k => `${data.comp[k].maintCost50}억원`, best: k => Object.keys(STRUCT).every(k2 => data.comp[k2].maintCost50 >= data.comp[k].maintCost50) },
                          { label: '내재 탄소', vals: k => `${data.comp[k].embodied}tCO₂`, best: k => Object.keys(STRUCT).every(k2 => data.comp[k2].embodied >= data.comp[k].embodied) },
                          { label: '50년 총 탄소', vals: k => `${data.comp[k].totalCarbon50.toLocaleString()}tCO₂`, best: k => Object.keys(STRUCT).every(k2 => data.comp[k2].totalCarbon50 >= data.comp[k].totalCarbon50) },
                          { label: '구조 안전성', vals: k => `${data.comp[k].safety}점`, best: k => Object.keys(STRUCT).every(k2 => data.comp[k2].safety <= data.comp[k].safety) },
                          { label: '내진 성능', vals: k => `${data.comp[k].seismic}점`, best: k => Object.keys(STRUCT).every(k2 => data.comp[k2].seismic <= data.comp[k].seismic) },
                          { label: '화재 안전', vals: k => `${data.comp[k].fire}점`, best: k => Object.keys(STRUCT).every(k2 => data.comp[k2].fire <= data.comp[k].fire) },
                          { label: '친환경 점수', vals: k => `${data.comp[k].ecoScore}점`, best: k => Object.keys(STRUCT).every(k2 => data.comp[k2].ecoScore <= data.comp[k].ecoScore) },
                          { label: '경제성 점수', vals: k => `${data.comp[k].econScore}점`, best: k => Object.keys(STRUCT).every(k2 => data.comp[k2].econScore <= data.comp[k].econScore) },
                          { label: '종합 적합도 ★', vals: k => `${data.comp[k].overall}점`, best: k => Object.keys(STRUCT).every(k2 => data.comp[k2].overall <= data.comp[k].overall) },
                        ].map((row, ri) => (
                          <tr key={ri} className={`${ri % 2 === 0 ? 'bg-slate-900/20' : 'bg-bim-dark/10'} hover:bg-slate-800/20 transition-colors ${row.label.includes('★') ? 'font-bold bg-bim-accent/5 border-t-2 border-bim-accent/20' : ''}`}>
                            <td className="py-2.5 px-4 text-bim-textMuted font-medium text-[11px]">{row.label}</td>
                            {Object.keys(STRUCT).map(k => {
                              const isBest = row.best && row.best(k);
                              const isSel = k === selKey;
                              return (
                                <td key={k} className={`py-2.5 px-4 text-center text-[11px] font-mono transition-all ${isSel ? 'font-bold' : ''}`}
                                  style={{ color: isSel ? STRUCT[k].color : isBest ? '#10B981' : '#94a3b8' }}>
                                  {row.vals(k)}
                                  {isBest && !row.label.includes('★') && <span className="ml-1 text-[9px] text-bim-emerald">✓최선</span>}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Quick ranking summary */}
                <div className="grid grid-cols-4 gap-3">
                  {Object.keys(STRUCT).sort((a,b) => data.comp[b].overall - data.comp[a].overall).map((k, rank) => (
                    <div key={k} className="p-4 rounded-xl border flex flex-col gap-2 transition-all"
                      style={{ borderColor: STRUCT[k].color + (selKey===k?'80':'30'), backgroundColor: STRUCT[k].color + (selKey===k?'12':'06') }}
                      onClick={() => setSelKey(k)}>
                      <div className="flex justify-between items-center">
                        <span className="text-[10px] font-bold text-bim-textMuted">#{rank+1}</span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded" style={{ color: STRUCT[k].color, backgroundColor: STRUCT[k].color + '20' }}>
                          {rank===0?'최우수':rank===1?'우수':rank===2?'보통':'검토'}
                        </span>
                      </div>
                      <p className="font-bold text-sm text-white">{STRUCT[k].short}</p>
                      <p className="text-[10px] text-bim-textMuted">{STRUCT[k].name}</p>
                      <div className="font-mono text-xl font-black" style={{ color: STRUCT[k].color }}>{data.comp[k].overall}점</div>
                      <div className="h-1 bg-slate-800 rounded-full overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${data.comp[k].overall}%`, backgroundColor: STRUCT[k].color }}></div>
                      </div>
                      <p className="text-[9px] text-bim-textMuted">클릭하여 분석 대상 변경</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── TAB: 3D MODEL (Secondary) ── */}
            {mainTab === '3d' && (
              <div className="p-4 flex flex-col gap-4 h-full">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-bim-textMuted flex items-center gap-2">
                    <i className="fa-solid fa-cube text-bim-accent"></i>
                    {SHAPE[shape].name} · {floors}층 · {STRUCT[selKey].short} 구조 — 3D 형태 참조 모델
                  </p>
                  <div className="flex gap-1 bg-slate-800/60 p-0.5 rounded border border-bim-border">
                    {[['full','종합'],['structure','골조'],['xray','X-Ray'],['wireframe','와이어']].map(([m,l]) => (
                      <button key={m} onClick={() => setRenderMode(m)}
                        className={`py-1 px-3 rounded text-[10px] font-bold transition-all ${renderMode===m?'bg-bim-accent text-white':'text-bim-textMuted hover:text-white'}`}>
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex-1 rounded-2xl overflow-hidden border border-bim-border" style={{minHeight: 500}}>
                  <ThreeDViewport shape={shape} floors={floors} structure={selKey} renderMode={renderMode} />
                </div>
              </div>
            )}

          </div>
        </div>
      </div>

      {/* ── PRINT-ONLY A4 REPORT ── */}
      <div className="print-only">
        <div className="print-header">
          <div className="flex justify-between items-start">
            <div>
              <h1 className="print-title" style={{fontSize:22,fontWeight:900,color:'#0F172A'}}>ArchLCA 건물 생애주기 분석 자동화 보고서</h1>
              <p style={{fontSize:11,color:'#475569',marginTop:4}}>AI-Automated Building Life Cycle Analysis & Decision Support Report</p>
            </div>
            <div style={{fontSize:11,color:'#475569',textAlign:'right'}}>
              <div><strong>보고서 ID:</strong> RPT-{Date.now().toString().slice(-6)}</div>
              <div><strong>생성 일시:</strong> {new Date().toLocaleString('ko-KR')}</div>
            </div>
          </div>
          <div className="print-meta-grid" style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:8,fontSize:11,color:'#475569',borderTop:'1px solid #CBD5E1',paddingTop:12,marginTop:12}}>
            <div><strong>건물 용도:</strong> {USAGE[usage].name}</div>
            <div><strong>건물 형태:</strong> {SHAPE[shape].name} · {floors}층</div>
            <div><strong>연면적:</strong> {area.toLocaleString()}㎡</div>
            <div><strong>분석 대상 구조:</strong> {STRUCT[selKey].name}</div>
            <div><strong>최적 추천 구조:</strong> {STRUCT[data.recKey].name} ({rec.overall}점)</div>
            <div><strong>우선순위:</strong> {PRIORITY[priority].name}</div>
          </div>
        </div>

        <div className="print-section">
          <h2 style={{fontSize:15,fontWeight:700,color:'#0F172A',borderBottom:'1px solid #CBD5E1',paddingBottom:6,marginBottom:12}}>1. 핵심 성능 지표 (KPI Summary)</h2>
          <table className="print-table">
            <thead><tr><th>항목</th><th>RC</th><th>Steel</th><th>SRC</th><th>CLT</th></tr></thead>
            <tbody>
              {[
                ['예상 공사비 (억원)', k => data.comp[k].initCost],
                ['공사기간 (개월)', k => data.comp[k].period],
                ['연간 에너지 (kWh/㎡)', k => data.comp[k].annualEnergyM2],
                ['50년 유지관리비 (억원)', k => data.comp[k].maintCost50],
                ['내재 탄소 (tCO₂e)', k => data.comp[k].embodied],
                ['50년 총 탄소 (tCO₂e)', k => data.comp[k].totalCarbon50.toLocaleString()],
                ['구조 안전성 (100)', k => data.comp[k].safety],
                ['내진 성능 (100)', k => data.comp[k].seismic],
                ['화재 저항 (100)', k => data.comp[k].fire],
                ['친환경 점수 (100)', k => data.comp[k].ecoScore],
                ['종합 적합도 ★ (100)', k => data.comp[k].overall],
              ].map(([label, getter]) => (
                <tr key={label}>
                  <td style={{fontWeight:600}}>{label}</td>
                  {Object.keys(STRUCT).map(k => <td key={k} style={{textAlign:'center',fontWeight:k===selKey?700:'normal',color:k===data.recKey&&label.includes('★')?'#1d4ed8':'inherit'}}>{getter(k)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="print-section">
          <h2 style={{fontSize:15,fontWeight:700,color:'#0F172A',borderBottom:'1px solid #CBD5E1',paddingBottom:6,marginBottom:12}}>2. AI 자동 분석 인사이트</h2>
          {data.insights.map((ins,i) => (
            <div key={i} style={{marginBottom:10,padding:'10px 14px',borderLeft:'3px solid #3B82F6',backgroundColor:'#F8FAFC',borderRadius:4}}>
              <strong style={{fontSize:12,color:'#1e3a5f'}}>{ins.title}</strong>
              <p style={{fontSize:11,color:'#475569',marginTop:4,lineHeight:1.6}} dangerouslySetInnerHTML={{__html:ins.body.replace(/<strong>/g,'').replace(/<\/strong>/g,'')}}></p>
            </div>
          ))}
        </div>

        <div className="print-footer" style={{marginTop:30,borderTop:'1px solid #CBD5E1',paddingTop:12,fontSize:10,color:'#64748B',textAlign:'center'}}>
          본 보고서는 AI 자동화 분석 엔진이 건축공학 데이터베이스 기반으로 산출한 의사결정 지원 자료입니다.<br />
          실제 인허가 및 시공을 위해서는 공인 구조기술사의 정밀 설계 검토가 별도로 필요합니다.<br />
          <strong>© 2026 ArchLCA Systems — Automated Engineering Analysis Platform</strong>
        </div>
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);
