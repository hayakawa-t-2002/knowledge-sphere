import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const rankNames = ['未設定', '認知', 'リテラシー', '実務', '習熟', '専門'];
const requiredApiVersion = 3;
const categoryColors = {
  数学: '#58e7ca',
  データ: '#64a8ff',
  エンジニアリング: '#9b7cff',
  人文: '#ffbf69',
  その他: '#e6edf7',
};
const dynamicCategoryPalette = ['#58e7ca', '#64a8ff', '#9b7cff', '#ffbf69', '#ff7f9f', '#62d6ff', '#c6df73', '#f08cff', '#ff9d66', '#77e0a5', '#8fb3ff', '#e6cf68'];

const sampleItems = [
  { id: 'linear-algebra', name: '線形代数', description: 'ベクトル、行列、線形写像の基礎', category: '数学', subcategory: '基礎数学', currentRank: 2, targetRank: 4, direction: [0.66, 0.42, 0.62], color: categoryColors.数学 },
  { id: 'calculus', name: '微分積分', description: '変化率と蓄積を扱う数学分野', category: '数学', subcategory: '基礎数学', currentRank: 2, targetRank: 3, direction: [0.22, 0.76, 0.61], color: categoryColors.数学 },
  { id: 'regression', name: '回帰分析', description: '変数間の関係をモデル化する統計手法', category: 'データ', subcategory: '統計学', currentRank: 3, targetRank: 4, direction: [0.76, 0.58, 0.12], color: categoryColors.データ },
  { id: 'data-visualization', name: 'データ可視化', description: 'データから伝わる視覚表現を設計する', category: 'データ', subcategory: '分析表現', currentRank: 3, targetRank: 5, direction: [0.84, -0.12, 0.52], color: categoryColors.データ },
  { id: 'frontend', name: 'フロントエンド', description: '操作しやすいWeb画面を設計・実装する', category: 'エンジニアリング', subcategory: 'Web開発', currentRank: 3, targetRank: 4, direction: [-0.25, -0.52, 0.82], color: categoryColors.エンジニアリング },
  { id: 'literature', name: '文学', description: '作品、表現、時代背景を読み解く', category: '人文', subcategory: '文学', currentRank: 1, targetRank: 3, direction: [-0.82, 0.36, 0.45], color: categoryColors.人文 },
  { id: 'philosophy', name: '哲学', description: '知識、存在、倫理について考える', category: '人文', subcategory: '哲学', currentRank: 1, targetRank: 4, direction: [-0.72, 0.68, -0.12], color: categoryColors.人文 },
  { id: 'history', name: '歴史', description: '出来事の連続と社会の変化を理解する', category: '人文', subcategory: '歴史', currentRank: 2, targetRank: 3, direction: [-0.54, -0.7, -0.46], color: categoryColors.人文 },
];

const storageKey = 'knowledge-world-items-v1';
const displayStorageKey = 'knowledge-world-display-v1';
const genreDirections = {
  数学: [0.58, 0.46, 0.67],
  データ: [0.84, -0.08, 0.53],
  エンジニアリング: [-0.36, -0.52, 0.77],
  人文: [-0.78, 0.34, 0.52],
  その他: [0.05, -0.86, -0.5],
};
let items = loadItems();
let selectedId = null;
let editingId = null;
let autoRotate = true;
let clickable = [];
let world = null;
let growthStartedAt = 0;
const initialDisplayState = loadDisplayState();
let viewLevel = initialDisplayState.viewLevel;
let focusGenre = null;
let focusCategory = null;
const displayOptions = initialDisplayState.options;
let backendAvailable = false;
let pendingProposal = null;
let pendingWorldUpdates = [];
let syncTimer = null;

const $ = (selector) => document.querySelector(selector);
const elements = {
  worldView: $('#world-view'),
  editView: $('#edit-view'),
  canvas: $('#globe-canvas'),
  rotationToggle: $('#rotation-toggle'),
  rotationLabel: $('.rotation-label'),
  pauseIcon: $('.pause-icon'),
  legend: $('#legend'),
  levelButtons: [...document.querySelectorAll('[data-level]')],
  displayOptionsToggle: $('#display-options-toggle'),
  displayOptionsPanel: $('#display-options'),
  displayOptionInputs: [...document.querySelectorAll('[data-option]')],
  focusBar: $('#focus-bar'),
  focusPath: $('#focus-path'),
  clearFocus: $('#clear-focus'),
  localStatus: $('#local-status'),
  localStatusLabel: $('#local-status-label'),
  detailPanel: $('#detail-panel'),
  detailClose: $('#detail-close'),
  detailName: $('#detail-name'),
  detailDescription: $('#detail-description'),
  detailColor: $('#detail-color'),
  detailCategory: $('#detail-category'),
  currentRankLabel: $('#current-rank-label'),
  targetRankLabel: $('#target-rank-label'),
  currentRankBar: $('#current-rank-bar'),
  targetRankBar: $('#target-rank-bar'),
  editSelected: $('#edit-selected'),
  itemCount: $('#item-count'),
  currentAverage: $('#current-average'),
  categoryCount: $('#category-count'),
  targetAverage: $('#target-average'),
  form: $('#knowledge-form'),
  formTitle: $('#form-title'),
  name: $('#item-name'),
  description: $('#item-description'),
  category: $('#item-category'),
  categoryOptions: $('#category-options'),
  subcategory: $('#item-subcategory'),
  subcategoryOptions: $('#subcategory-options'),
  currentRank: $('#current-rank'),
  targetRank: $('#target-rank'),
  cancelEdit: $('#cancel-edit'),
  notice: $('#form-notice'),
  submit: $('#submit-button'),
  libraryCount: $('#library-count'),
  list: $('#knowledge-list'),
  worldUpdate: $('#world-update'),
  worldUpdateResult: $('#world-update-result'),
  worldUpdateSummary: $('#world-update-summary'),
  worldUpdateChanges: $('#world-update-changes'),
  worldUpdateApply: $('#world-update-apply'),
  worldUpdateClose: $('#world-update-close'),
  aiStatus: $('#ai-status'),
  aiSuggest: $('#ai-suggest'),
  aiResult: $('#ai-result'),
  aiResultPath: $('#ai-result-path'),
  aiResultReason: $('#ai-result-reason'),
  aiResultNeighbors: $('#ai-result-neighbors'),
  aiApply: $('#ai-apply'),
};

for (let rank = 1; rank <= 5; rank += 1) {
  const label = `${rank} · ${rankNames[rank]}`;
  elements.currentRank.add(new Option(label, String(rank)));
  elements.targetRank.add(new Option(label, String(rank)));
}
elements.currentRank.value = '1';
elements.targetRank.value = '3';
updateCategoryOptions();
updateSubcategoryOptions();
elements.category.addEventListener('input', updateSubcategoryOptions);

document.querySelectorAll('.tab-button').forEach((button) => {
  button.addEventListener('click', () => setView(button.dataset.view));
});

elements.levelButtons.forEach((button) => {
  button.addEventListener('click', () => {
    viewLevel = button.dataset.level;
    if (viewLevel === 'genre') {
      focusGenre = null;
      focusCategory = null;
      selectedId = null;
    }
    saveDisplayState();
    refreshUI(false);
  });
});

elements.displayOptionsToggle.addEventListener('click', () => {
  const isOpen = !elements.displayOptionsPanel.classList.contains('is-hidden');
  elements.displayOptionsPanel.classList.toggle('is-hidden', isOpen);
  elements.displayOptionsToggle.setAttribute('aria-expanded', String(!isOpen));
});

elements.displayOptionInputs.forEach((input) => {
  input.checked = displayOptions[input.dataset.option];
  input.addEventListener('change', () => {
    displayOptions[input.dataset.option] = input.checked;
    saveDisplayState();
    refreshUI(false);
  });
});

elements.clearFocus.addEventListener('click', () => {
  focusGenre = null;
  focusCategory = null;
  selectedId = null;
  refreshUI(false);
});

elements.aiSuggest.addEventListener('click', requestClassificationProposal);
elements.worldUpdate.addEventListener('click', requestWorldUpdate);
elements.worldUpdateApply.addEventListener('click', applyWorldUpdate);
elements.worldUpdateClose.addEventListener('click', () => {
  pendingWorldUpdates = [];
  elements.worldUpdateResult.classList.add('is-hidden');
});
elements.aiApply.addEventListener('click', () => {
  if (!pendingProposal) return;
  elements.category.value = pendingProposal.category;
  updateSubcategoryOptions();
  elements.subcategory.value = pendingProposal.subcategory;
  if (!elements.description.value.trim() && pendingProposal.description) elements.description.value = pendingProposal.description;
  showNotice('AIの分類候補を入力欄へ反映しました。保存すると確定します。');
});

elements.rotationToggle.addEventListener('click', () => {
  autoRotate = !autoRotate;
  controls.autoRotate = autoRotate;
  elements.rotationToggle.setAttribute('aria-pressed', String(autoRotate));
  elements.rotationLabel.textContent = autoRotate ? '自動回転を止める' : '自動回転を再開';
  elements.pauseIcon.textContent = autoRotate ? 'Ⅱ' : '▶';
});

elements.detailClose.addEventListener('click', () => {
  selectedId = null;
  refreshUI(false);
});

elements.editSelected.addEventListener('click', () => {
  const item = items.find((candidate) => candidate.id === selectedId);
  if (!item) return;
  beginEdit(item);
  setView('edit');
});

elements.cancelEdit.addEventListener('click', resetForm);
elements.form.addEventListener('submit', (event) => {
  event.preventDefault();
  const name = elements.name.value.trim();
  if (!name) {
    showNotice('項目名を入力してください。', true);
    return;
  }
  const category = elements.category.value.trim();
  if (!category) {
    showNotice('分野を入力するか、AIの分類提案を反映してください。', true);
    elements.category.focus();
    return;
  }
  const formValue = {
    name,
    description: elements.description.value.trim() || `${name}について学ぶ`,
    category,
    subcategory: elements.subcategory.value.trim() || defaultSubcategory({ category }),
    currentRank: Number(elements.currentRank.value),
    targetRank: Number(elements.targetRank.value),
  };

  if (editingId) {
    items = items.map((item) => item.id === editingId ? {
      ...item,
      ...formValue,
      color: colorForCategory(formValue.category),
    } : item);
    selectedId = editingId;
    showNotice('変更を知識世界へ反映しました。');
  } else {
    const id = `${Date.now()}-${name}`;
    items.push({
      ...formValue,
      id,
      direction: directionForIndex(items.length + 3),
      color: colorForCategory(formValue.category),
    });
    selectedId = id;
    showNotice('新しい領域を追加しました。球体の変化を確認できます。');
  }
  saveItems();
  resetForm(false);
  refreshUI(true);
});

function setView(view) {
  document.querySelectorAll('.tab-button').forEach((button) => button.classList.toggle('is-active', button.dataset.view === view));
  elements.worldView.classList.toggle('is-active', view === 'world');
  elements.editView.classList.toggle('is-active', view === 'edit');
  if (view === 'world') setTimeout(resizeRenderer, 30);
}

function beginEdit(item) {
  editingId = item.id;
  elements.formTitle.textContent = '項目を編集';
  elements.name.value = item.name;
  elements.description.value = item.description;
  elements.category.value = item.category;
  elements.subcategory.value = defaultSubcategory(item);
  updateSubcategoryOptions();
  elements.currentRank.value = String(item.currentRank);
  elements.targetRank.value = String(item.targetRank);
  elements.cancelEdit.classList.remove('is-hidden');
  elements.submit.innerHTML = '<span>✓</span>変更を保存';
  showNotice('');
}

function resetForm(clearNotice = true) {
  editingId = null;
  elements.form.reset();
  elements.category.value = '';
  elements.subcategory.value = '';
  updateSubcategoryOptions();
  elements.currentRank.value = '1';
  elements.targetRank.value = '3';
  elements.formTitle.textContent = '知識を追加';
  elements.cancelEdit.classList.add('is-hidden');
  elements.submit.innerHTML = '<span>＋</span>知識世界に追加';
  pendingProposal = null;
  elements.aiResult.classList.add('is-hidden');
  if (clearNotice) showNotice('');
}

function showNotice(message, isError = false) {
  elements.notice.textContent = message;
  elements.notice.style.color = isError ? '#ff9eaa' : '';
}

function loadItems() {
  try {
    const saved = localStorage.getItem(storageKey);
    const loaded = saved ? JSON.parse(saved) : structuredClone(sampleItems);
    return loaded.map((item) => ({ ...item, color: colorForCategory(item.category) }));
  } catch {
    return structuredClone(sampleItems);
  }
}

function loadDisplayState() {
  const fallback = {
    viewLevel: 'genre',
    options: { showCurrent: true, showTarget: true, showLabels: true, showRelations: true, showDensity: true },
  };
  try {
    const saved = JSON.parse(localStorage.getItem(displayStorageKey));
    return {
      viewLevel: ['auto', 'genre', 'category', 'knowledge'].includes(saved?.viewLevel) ? saved.viewLevel : fallback.viewLevel,
      options: { ...fallback.options, ...(saved?.options ?? {}) },
    };
  } catch {
    return fallback;
  }
}

function saveItems() {
  try { localStorage.setItem(storageKey, JSON.stringify(items)); } catch { /* ローカル保存が無効でも表示は継続する。 */ }
  if (backendAvailable) {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      apiRequest('/api/nodes/sync', { method: 'POST', body: JSON.stringify({ items }) }).catch(() => setConnectionStatus(true, false));
    }, 120);
  }
}

function saveDisplayState() {
  try { localStorage.setItem(displayStorageKey, JSON.stringify({ viewLevel, options: displayOptions })); } catch { /* 表示設定を保存できなくても操作は継続する。 */ }
}

function defaultSubcategory(item) {
  if (item.subcategory) return item.subcategory;
  const defaults = { 数学: '基礎数学', データ: 'データ分析', エンジニアリング: 'ソフトウェア開発', 人文: '人文知' };
  return defaults[item.category] ?? item.category ?? '未分類';
}

function stableHash(value) {
  let hash = 2166136261;
  for (const character of String(value)) {
    hash ^= character.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function colorForCategory(category) {
  return categoryColors[category] ?? dynamicCategoryPalette[stableHash(category) % dynamicCategoryPalette.length];
}

function directionForCategory(category) {
  const first = stableHash(category);
  const second = stableHash(`${category}:direction`);
  const y = (first / 0xffffffff) * 1.7 - .85;
  const radius = Math.sqrt(Math.max(.08, 1 - y * y));
  const angle = (second / 0xffffffff) * Math.PI * 2;
  return [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
}

function updateCategoryOptions() {
  const categories = [...new Set([...Object.keys(categoryColors).filter((name) => name !== 'その他'), ...items.map((item) => item.category).filter(Boolean)])]
    .sort((a, b) => a.localeCompare(b, 'ja'));
  elements.categoryOptions.innerHTML = categories.map((name) => `<option value="${escapeHtml(name)}"></option>`).join('');
}

function renderLegend() {
  const categories = [...new Set(items.map((item) => item.category).filter(Boolean))];
  elements.legend.innerHTML = categories.map((name) => {
    const color = colorForCategory(name);
    return `<span class="legend-item"><i style="background:${color};box-shadow:0 0 10px ${color}"></i>${escapeHtml(name)}</span>`;
  }).join('');
}

function updateSubcategoryOptions() {
  const category = elements.category.value;
  const choices = [...new Set(items.filter((item) => item.category === category).map(defaultSubcategory))].sort((a, b) => a.localeCompare(b, 'ja'));
  elements.subcategoryOptions.innerHTML = choices.map((name) => `<option value="${escapeHtml(name)}"></option>`).join('');
}

async function apiRequest(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers ?? {}) },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `API error: ${response.status}`);
  return payload;
}

function setConnectionStatus(database, ollama) {
  elements.localStatus.classList.toggle('is-offline', !database);
  if (!database) elements.localStatusLabel.textContent = 'ブラウザ内保存';
  else if (ollama) elements.localStatusLabel.textContent = 'SQLite・Ollama 検出';
  else elements.localStatusLabel.textContent = 'SQLite 接続・AI停止';
  elements.aiStatus.textContent = ollama ? 'Ollama モデル検出済み' : 'Ollama 停止中';
}

async function initializeBackend() {
  try {
    const health = await apiRequest('/api/health');
    if (Number(health.apiVersion ?? 0) < requiredApiVersion) {
      backendAvailable = false;
      setConnectionStatus(true, Boolean(health.ollama));
      elements.aiStatus.textContent = 'サーバーの再起動が必要';
      elements.worldUpdateResult.classList.remove('is-hidden');
      elements.worldUpdateSummary.textContent = 'アプリを再起動してください';
      elements.worldUpdateChanges.innerHTML = '<p>画面とローカルサーバーの版が一致していません。黒い画面を閉じ、起動用ファイルから開き直してください。</p>';
      return;
    }
    backendAvailable = true;
    setConnectionStatus(Boolean(health.database), Boolean(health.ollama));
    const stored = await apiRequest('/api/nodes');
    if (stored.items?.length) {
      items = stored.items.map((item) => ({ ...item, color: colorForCategory(item.category) }));
      try { localStorage.setItem(storageKey, JSON.stringify(items)); } catch { /* SQLite側のデータは維持される。 */ }
    } else {
      await apiRequest('/api/nodes/sync', { method: 'POST', body: JSON.stringify({ items }) });
    }
    updateCategoryOptions();
    updateSubcategoryOptions();
    refreshUI(false);
  } catch {
    backendAvailable = false;
    setConnectionStatus(false, false);
  }
}

async function requestClassificationProposal() {
  const name = elements.name.value.trim();
  if (!name) {
    showNotice('AIへ相談する前に項目名を入力してください。', true);
    elements.name.focus();
    return;
  }
  if (!backendAvailable) {
    showNotice('ローカルサーバーへ接続できません。起動用バッチから開き直してください。', true);
    return;
  }
  elements.aiSuggest.disabled = true;
  elements.aiSuggest.textContent = '分類を考えています…';
  elements.aiStatus.textContent = '推論中';
  elements.aiResult.classList.add('is-hidden');
  showNotice('ローカルLLMとエンベディングで候補を作成しています。');
  try {
    const proposal = await apiRequest('/api/classification/propose', {
      method: 'POST',
      body: JSON.stringify({
        name,
        description: elements.description.value.trim(),
        category: elements.category.value.trim(),
        subcategory: elements.subcategory.value.trim(),
      }),
    });
    pendingProposal = proposal;
    const confidence = Math.round((pendingProposal.confidence ?? 0) * 100);
    const newCategoryLabel = pendingProposal.isNewCategory ? '・新規ジャンル' : '';
    elements.aiResultPath.textContent = `${pendingProposal.category} › ${pendingProposal.subcategory}（${confidence}%${newCategoryLabel}）`;
    elements.aiResultReason.textContent = pendingProposal.reason;
    elements.aiResultNeighbors.innerHTML = (pendingProposal.neighbors ?? []).map((neighbor) => `<span>近い知識：${escapeHtml(neighbor.name)}</span>`).join('');
    elements.aiResult.classList.remove('is-hidden');
    elements.aiStatus.textContent = pendingProposal.model === 'embedding-fallback' ? '近傍から提案' : `AI提案 · ${pendingProposal.model}`;
    showNotice('提案を確認し、必要なら入力欄へ反映してください。');
  } catch (error) {
    pendingProposal = null;
    elements.aiStatus.textContent = '提案に失敗';
    showNotice(error.message || '分類候補を作成できませんでした。', true);
  } finally {
    elements.aiSuggest.disabled = false;
    elements.aiSuggest.textContent = '分類を提案してもらう';
  }
}

async function requestWorldUpdate() {
  if (!backendAvailable) {
    elements.worldUpdateResult.classList.remove('is-hidden');
    elements.worldUpdateSummary.textContent = 'ローカルAIへ接続できません';
    elements.worldUpdateChanges.innerHTML = '<p>起動用ファイルからアプリを開き直してください。</p>';
    return;
  }
  elements.worldUpdate.disabled = true;
  elements.worldUpdate.textContent = '全体を分析中…';
  elements.worldUpdateResult.classList.remove('is-hidden');
  elements.worldUpdateApply.classList.add('is-hidden');
  elements.worldUpdateSummary.textContent = `${items.length}件の分類とつながりを確認しています`;
  elements.worldUpdateChanges.innerHTML = '<p>ローカルLLMで再分析しています。初回は数分かかる場合があります。</p>';
  try {
    const result = await apiRequest('/api/world/reanalyze', { method: 'POST', body: '{}' });
    pendingWorldUpdates = result.changes ?? [];
    const analysisNote = result.warning ? ` ${result.warning}` : '';
    if (result.model === 'local-rule-fallback') {
      elements.localStatusLabel.textContent = 'SQLite・ローカル規則';
      elements.aiStatus.textContent = 'Ollama 要修復';
    }
    if (!pendingWorldUpdates.length) {
      elements.worldUpdateSummary.textContent = `${result.analyzedCount ?? items.length}件を確認しました`;
      elements.worldUpdateChanges.innerHTML = `<p>現在の分類から変更する候補はありません。${escapeHtml(analysisNote)}</p>`;
      return;
    }
    elements.worldUpdateSummary.textContent = result.model === 'local-rule-fallback'
      ? `${pendingWorldUpdates.length}件の変更候補（ローカル規則）`
      : `${pendingWorldUpdates.length}件の変更候補があります`;
    elements.worldUpdateChanges.innerHTML = pendingWorldUpdates.map((change) => `
      <div class="world-update-change">
        <strong>${escapeHtml(change.name)}</strong>
        <span>${escapeHtml(change.fromCategory)} › ${escapeHtml(change.fromSubcategory)} → ${escapeHtml(change.category)} › ${escapeHtml(change.subcategory)}</span>
        <span>${escapeHtml(change.reason)}</span>
      </div>
    `).join('') + (analysisNote ? `<p>${escapeHtml(analysisNote)}</p>` : '');
    elements.worldUpdateApply.classList.remove('is-hidden');
  } catch (error) {
    pendingWorldUpdates = [];
    elements.worldUpdateSummary.textContent = '更新候補を作成できませんでした';
    elements.worldUpdateChanges.innerHTML = `<p>${escapeHtml(error.message || 'ローカルLLMの状態を確認してください。')}</p>`;
  } finally {
    elements.worldUpdate.disabled = false;
    elements.worldUpdate.textContent = '知識世界を更新';
  }
}

function applyWorldUpdate() {
  if (!pendingWorldUpdates.length) return;
  const updatesById = new Map(pendingWorldUpdates.map((change) => [change.id, change]));
  items = items.map((item) => {
    const change = updatesById.get(item.id);
    if (!change) return item;
    return {
      ...item,
      category: change.category,
      subcategory: change.subcategory,
      color: colorForCategory(change.category),
    };
  });
  const appliedCount = pendingWorldUpdates.length;
  pendingWorldUpdates = [];
  saveItems();
  refreshUI(true);
  elements.worldUpdateSummary.textContent = `${appliedCount}件の変更を反映しました`;
  elements.worldUpdateChanges.innerHTML = '<p>球体の分類と配置を更新しました。</p>';
  elements.worldUpdateApply.classList.add('is-hidden');
}

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]);
}

function resolvedViewLevel() {
  if (viewLevel !== 'auto') return viewLevel;
  if (focusCategory) return 'knowledge';
  if (focusGenre) return 'category';
  return 'genre';
}

function updateDisplayUI() {
  elements.levelButtons.forEach((button) => button.classList.toggle('is-active', button.dataset.level === viewLevel));
  elements.displayOptionInputs.forEach((input) => { input.checked = displayOptions[input.dataset.option]; });
  const path = [focusGenre, focusCategory].filter(Boolean);
  elements.focusBar.classList.toggle('is-hidden', path.length === 0);
  elements.focusPath.textContent = path.length ? `表示中：${path.join(' › ')}` : '';
}

function refreshUI(grow = false) {
  const selected = items.find((item) => item.id === selectedId);
  updateCategoryOptions();
  renderLegend();
  updateDisplayUI();
  elements.detailPanel.classList.toggle('is-hidden', !selected);
  elements.detailPanel.setAttribute('aria-hidden', String(!selected));

  if (selected) {
    elements.detailName.textContent = selected.name;
    elements.detailDescription.textContent = selected.description;
    elements.detailColor.style.background = selected.color;
    elements.detailColor.style.boxShadow = `0 0 16px ${selected.color}`;
    elements.detailCategory.textContent = `${selected.category} › ${defaultSubcategory(selected)}`;
    elements.currentRankLabel.textContent = rankNames[selected.currentRank];
    elements.targetRankLabel.textContent = rankNames[selected.targetRank];
    elements.currentRankBar.style.width = `${selected.currentRank * 20}%`;
    elements.targetRankBar.style.width = `${selected.targetRank * 20}%`;
    elements.editSelected.disabled = false;
  } else {
    elements.detailName.textContent = '項目を選択';
    elements.detailDescription.textContent = '入力・編集画面から知識を追加してください。';
    elements.currentRankLabel.textContent = '—';
    elements.targetRankLabel.textContent = '—';
    elements.currentRankBar.style.width = '0';
    elements.targetRankBar.style.width = '0';
    elements.editSelected.disabled = true;
  }

  const currentAverage = items.reduce((sum, item) => sum + item.currentRank, 0) / Math.max(1, items.length);
  const targetAverage = items.reduce((sum, item) => sum + item.targetRank, 0) / Math.max(1, items.length);
  elements.itemCount.textContent = String(items.length);
  elements.currentAverage.textContent = currentAverage.toFixed(1);
  elements.categoryCount.textContent = String(new Set(items.map((item) => item.category)).size);
  elements.targetAverage.textContent = `領域 · 平均目標 ${targetAverage.toFixed(1)}`;
  elements.libraryCount.textContent = `${items.length}項目`;

  elements.list.innerHTML = items.map((item) => `
    <article class="knowledge-row" data-id="${escapeHtml(item.id)}">
      <button class="knowledge-dot select-dot" type="button" aria-label="${escapeHtml(item.name)}を球体で選択" style="background:${item.color};box-shadow:0 0 12px ${item.color}"></button>
      <div class="knowledge-copy"><div><h3>${escapeHtml(item.name)}</h3><small>${escapeHtml(item.category)} › ${escapeHtml(defaultSubcategory(item))}</small></div><p>${escapeHtml(item.description)}</p></div>
      <div class="row-rank"><p>${rankNames[item.currentRank]} → ${rankNames[item.targetRank]}</p><div class="rank-bar"><span style="width:${item.currentRank * 20}%"></span></div></div>
      <button class="row-action edit-action" type="button" aria-label="${escapeHtml(item.name)}を編集">✎</button>
      <button class="row-action delete delete-action" type="button" aria-label="${escapeHtml(item.name)}を削除">×</button>
    </article>
  `).join('');

  elements.list.querySelectorAll('.knowledge-row').forEach((row) => {
    const id = row.dataset.id;
    row.querySelector('.select-dot').addEventListener('click', () => {
      const item = items.find((candidate) => candidate.id === id);
      selectedId = id;
      focusGenre = item?.category ?? null;
      focusCategory = item ? defaultSubcategory(item) : null;
      viewLevel = 'knowledge';
      saveDisplayState();
      refreshUI(false);
      setView('world');
    });
    row.querySelector('.edit-action').addEventListener('click', () => beginEdit(items.find((item) => item.id === id)));
    row.querySelector('.delete-action').addEventListener('click', () => {
      items = items.filter((item) => item.id !== id);
      if (selectedId === id) selectedId = null;
      if (editingId === id) resetForm();
      saveItems();
      showNotice('項目を削除しました。');
      refreshUI(true);
    });
  });
  buildWorld(grow);
}

function directionForIndex(index) {
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const y = 1 - ((index + .5) / Math.max(index + 2, 9)) * 2;
  const radius = Math.sqrt(Math.max(.08, 1 - y * y));
  const angle = index * goldenAngle;
  return [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
}

function normalized(direction) { return new THREE.Vector3(...direction).normalize(); }

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x05070c, .044);
const camera = new THREE.PerspectiveCamera(38, 1, .1, 100);
camera.position.set(0, .35, 8.8);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
elements.canvas.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = .055;
controls.enablePan = false;
controls.minDistance = 5.7;
controls.maxDistance = 13;
controls.autoRotate = true;
controls.autoRotateSpeed = .52;

scene.add(new THREE.AmbientLight(0x9dc8ff, .68));
const keyLight = new THREE.DirectionalLight(0xb6fff1, 2.8);
keyLight.position.set(4, 5, 6);
scene.add(keyLight);
const rimLight = new THREE.PointLight(0x705cff, 32, 14);
rimLight.position.set(-4, -2, -4);
scene.add(rimLight);

const starCount = 900;
const starPositions = new Float32Array(starCount * 3);
for (let index = 0; index < starCount; index += 1) {
  const radius = 10 + Math.random() * 18;
  const theta = Math.random() * Math.PI * 2;
  const phi = Math.acos(2 * Math.random() - 1);
  starPositions[index * 3] = radius * Math.sin(phi) * Math.cos(theta);
  starPositions[index * 3 + 1] = radius * Math.cos(phi);
  starPositions[index * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
}
const starsGeometry = new THREE.BufferGeometry();
starsGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
const stars = new THREE.Points(starsGeometry, new THREE.PointsMaterial({ color: 0xb7cee6, size: .018, transparent: true, opacity: .55 }));
scene.add(stars);

function disposeWorld(group) {
  group.traverse((object) => {
    if (object.geometry) object.geometry.dispose();
    if (object.material) {
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => {
        if (material.map) material.map.dispose();
        material.dispose();
      });
    }
  });
  scene.remove(group);
}

function rankRadius(rank, sphereRadius) {
  return sphereRadius * (.2 + rank * .15);
}

function addSphereGrid(group, radius, color, opacity) {
  const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
  const segments = 96;
  [-60, -30, 0, 30, 60].forEach((latitude) => {
    const phi = THREE.MathUtils.degToRad(latitude);
    const y = Math.sin(phi) * radius;
    const ringRadius = Math.cos(phi) * radius;
    const points = [];
    for (let index = 0; index < segments; index += 1) {
      const angle = index / segments * Math.PI * 2;
      points.push(new THREE.Vector3(Math.cos(angle) * ringRadius, y, Math.sin(angle) * ringRadius));
    }
    group.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), material.clone()));
  });
  for (let longitude = 0; longitude < 180; longitude += 30) {
    const rotation = THREE.MathUtils.degToRad(longitude);
    const points = [];
    for (let index = 0; index < segments; index += 1) {
      const angle = index / segments * Math.PI * 2;
      points.push(new THREE.Vector3(
        Math.sin(angle) * Math.cos(rotation) * radius,
        Math.cos(angle) * radius,
        Math.sin(angle) * Math.sin(rotation) * radius,
      ));
    }
    group.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), material.clone()));
  }
}

function makeRankLabel(text, color = '#d9f7f2') {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 80;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = 'rgba(4, 9, 16, .72)';
  context.beginPath();
  context.roundRect(4, 8, 304, 60, 18);
  context.fill();
  context.strokeStyle = 'rgba(137, 231, 218, .35)';
  context.lineWidth = 2;
  context.stroke();
  context.fillStyle = color;
  context.font = '700 27px "Yu Gothic UI", sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, 156, 39);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthTest: false }));
  sprite.scale.set(.82, .205, 1);
  sprite.renderOrder = 10;
  return sprite;
}

function makeConeFrame(direction, length, width, color, opacity, dashed = false) {
  const edges = new THREE.EdgesGeometry(new THREE.ConeGeometry(width, length, 7, 1, true));
  const material = dashed
    ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: .07, gapSize: .055, depthWrite: false })
    : new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
  const frame = new THREE.LineSegments(edges, material);
  frame.position.copy(direction).multiplyScalar(length / 2);
  frame.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
  if (dashed) frame.computeLineDistances();
  return frame;
}

function averageRank(members, property) {
  return members.reduce((sum, item) => sum + Number(item[property] || 1), 0) / Math.max(1, members.length);
}

function averageDirection(members, fallback) {
  const result = members.reduce((sum, item) => sum.add(normalized(item.direction)), new THREE.Vector3());
  return result.lengthSq() > .001 ? result.normalize() : normalized(fallback);
}

function aggregateNode(nodeType, name, genre, subcategory, members, direction, context = false) {
  return {
    id: `${nodeType}:${genre}:${subcategory ?? ''}`,
    nodeType,
    name,
    genre,
    subcategory,
    members,
    count: members.length,
    direction: normalized(direction),
    currentRank: averageRank(members, 'currentRank'),
    targetRank: averageRank(members, 'targetRank'),
    color: colorForCategory(genre),
    context,
  };
}

function genreNodes() {
  return [...new Set(items.map((item) => item.category).filter(Boolean))].map((genre) => {
    const members = items.filter((item) => item.category === genre);
    return members.length ? aggregateNode('genre', genre, genre, null, members, genreDirections[genre] ?? directionForCategory(genre)) : null;
  }).filter(Boolean);
}

function categoryNodes(genres = null) {
  const groups = new Map();
  items.filter((item) => !genres || genres.includes(item.category)).forEach((item) => {
    const subcategory = defaultSubcategory(item);
    const key = `${item.category}::${subcategory}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  });
  return [...groups.entries()].map(([key, members]) => {
    const [genre, subcategory] = key.split('::');
    const genreDirection = genreDirections[genre] ?? directionForCategory(genre);
    const memberDirection = averageDirection(members, genreDirection);
    const direction = memberDirection.lerp(normalized(genreDirection), .22).normalize();
    return aggregateNode('category', subcategory, genre, subcategory, members, direction);
  });
}

function knowledgeNode(item) {
  return {
    id: item.id,
    nodeType: 'knowledge',
    itemId: item.id,
    name: item.name,
    genre: item.category,
    subcategory: defaultSubcategory(item),
    members: [item],
    count: 1,
    direction: normalized(item.direction),
    currentRank: item.currentRank,
    targetRank: item.targetRank,
    color: item.color,
    context: false,
  };
}

function renderNodes() {
  const level = resolvedViewLevel();
  const genres = genreNodes();
  if (level === 'genre') return genres;
  if (level === 'category') {
    const main = categoryNodes(focusGenre ? [focusGenre] : null);
    if (!focusGenre) return main;
    return main.concat(genres.filter((node) => node.genre !== focusGenre).map((node) => ({ ...node, context: true })));
  }
  let visibleItems = items;
  if (focusCategory) visibleItems = items.filter((item) => item.category === focusGenre && defaultSubcategory(item) === focusCategory);
  else if (focusGenre) visibleItems = items.filter((item) => item.category === focusGenre);
  const main = visibleItems.map(knowledgeNode);
  if (!focusGenre) return main;
  return main.concat(genres.filter((node) => node.genre !== focusGenre).map((node) => ({ ...node, context: true })));
}

function makeWorldLabel(text, color, count = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = 420;
  canvas.height = 84;
  const context = canvas.getContext('2d');
  context.fillStyle = 'rgba(4, 9, 16, .82)';
  context.beginPath();
  context.roundRect(4, 8, 404, 62, 18);
  context.fill();
  context.strokeStyle = `${color}88`;
  context.lineWidth = 2;
  context.stroke();
  context.fillStyle = '#eefbf9';
  context.font = '700 25px "Yu Gothic UI", sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(count > 1 ? `${text}  ·  ${count}` : text, 206, 39);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthTest: false }));
  sprite.scale.set(1.05, .21, 1);
  sprite.renderOrder = 12;
  return sprite;
}

function addDensityCloud(group, node, radius, sphereRadius) {
  if (!displayOptions.showDensity || node.context) return;
  const amount = Math.min(42, 8 + node.count * 6);
  const positions = new Float32Array(amount * 3);
  const helper = Math.abs(node.direction.y) < .9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const tangent = new THREE.Vector3().crossVectors(node.direction, helper).normalize();
  const bitangent = new THREE.Vector3().crossVectors(node.direction, tangent).normalize();
  for (let index = 0; index < amount; index += 1) {
    const angle = index * 2.399963;
    const spread = (.035 + Math.sqrt((index + 1) / amount) * (.11 + node.count * .012));
    const inward = Math.min(.16, index / amount * .13);
    const point = node.direction.clone().multiplyScalar(Math.min(sphereRadius * .96, radius - inward));
    point.add(tangent.clone().multiplyScalar(Math.cos(angle) * spread));
    point.add(bitangent.clone().multiplyScalar(Math.sin(angle) * spread));
    positions.set([point.x, point.y, point.z], index * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  group.add(new THREE.Points(geometry, new THREE.PointsMaterial({ color: node.color, size: .022, transparent: true, opacity: .42, depthWrite: false })));
}

function buildWorld(grow = false) {
  if (world) disposeWorld(world);
  world = new THREE.Group();
  world.rotation.z = -.08;
  scene.add(world);
  clickable = [];
  const breadth = new Set(items.map((item) => item.category)).size + new Set(items.map(defaultSubcategory)).size * .35 + items.length * .08;
  const baseRadius = THREE.MathUtils.clamp(2.16 + Math.log1p(breadth) * .075, 2.22, 2.46);

  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(baseRadius, 64, 44),
    new THREE.MeshPhysicalMaterial({ color: 0x77c8d7, roughness: .22, metalness: .08, transparent: true, opacity: .055, side: THREE.DoubleSide, depthWrite: false }),
  );
  world.add(shell);
  addSphereGrid(world, baseRadius, 0x8fdbe1, .17);

  for (let rank = 1; rank <= 5; rank += 1) {
    const radius = rankRadius(rank, baseRadius);
    const rankShell = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 18, 12),
      new THREE.MeshBasicMaterial({ color: rank === 5 ? 0x9eeae2 : 0x6ba9ba, wireframe: true, transparent: true, opacity: rank === 5 ? .09 : .045, depthWrite: false }),
    );
    rankShell.visible = true;
    world.add(rankShell);
  }

  const axisEnd = new THREE.Vector3(0, rankRadius(5, baseRadius), 0);
  world.add(new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), axisEnd]),
    new THREE.LineBasicMaterial({ color: 0xc8fff4, transparent: true, opacity: .78, depthWrite: false }),
  ));
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(.11, 2), new THREE.MeshBasicMaterial({ color: 0xb8fff2 }));
  world.add(core);
  rankNames.slice(1).forEach((name, index) => {
    const radius = rankRadius(index + 1, baseRadius);
    const node = new THREE.Mesh(new THREE.SphereGeometry(.045, 12, 12), new THREE.MeshBasicMaterial({ color: 0xd8fff7 }));
    node.position.set(0, radius, 0);
    world.add(node);
    if (displayOptions.showLabels) {
      const label = makeRankLabel(`${index + 1}  ${name}`);
      label.position.set(.5, radius, .03);
      world.add(label);
    }
  });

  const nodes = renderNodes();
  nodes.forEach((node) => {
    const direction = node.direction;
    const currentRadius = rankRadius(node.currentRank, baseRadius);
    const targetRadius = rankRadius(node.targetRank, baseRadius);
    const color = new THREE.Color(node.color);
    const isSelected = node.itemId === selectedId;
    const opacity = node.context ? .12 : 1;
    const territoryWidth = node.nodeType === 'genre' ? .31 + Math.min(.17, node.count * .025) : node.nodeType === 'category' ? .24 + Math.min(.1, node.count * .02) : .15;

    if (displayOptions.showTarget && !node.context) world.add(makeConeFrame(direction, targetRadius, territoryWidth * 1.13, 0xe5fbff, isSelected ? .48 : .2, true));
    if (displayOptions.showCurrent) world.add(makeConeFrame(direction, currentRadius, territoryWidth, color, (isSelected ? .95 : .58) * opacity));

    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(isSelected ? .115 : node.nodeType === 'genre' ? .13 : node.nodeType === 'category' ? .1 : .076, 18, 18),
      new THREE.MeshBasicMaterial({ color: displayOptions.showCurrent ? color : 0xa7bbc8, transparent: true, opacity: (isSelected ? 1 : .88) * opacity }),
    );
    marker.position.copy(direction).multiplyScalar(currentRadius);
    world.add(marker);

    const hitTarget = new THREE.Mesh(
      new THREE.SphereGeometry(node.nodeType === 'genre' ? .25 : .19, 12, 12),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    hitTarget.position.copy(marker.position);
    hitTarget.userData = { nodeType: node.nodeType, itemId: node.itemId, genre: node.genre, subcategory: node.subcategory };
    clickable.push(hitTarget);
    world.add(hitTarget);

    const haloSize = territoryWidth * .52;
    const halo = new THREE.Mesh(new THREE.RingGeometry(haloSize, haloSize + .035, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: (isSelected ? .82 : .3) * opacity, side: THREE.DoubleSide, depthWrite: false }));
    halo.position.copy(direction).multiplyScalar(currentRadius + .01);
    halo.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), direction);
    world.add(halo);

    if (displayOptions.showTarget && !node.context) {
      const targetRing = new THREE.Mesh(new THREE.TorusGeometry(territoryWidth * 1.13, .008, 8, 34), new THREE.MeshBasicMaterial({ color: 0xe7f6ff, transparent: true, opacity: isSelected ? .76 : .38, depthWrite: false }));
      targetRing.position.copy(direction).multiplyScalar(targetRadius);
      targetRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), direction);
      world.add(targetRing);
    }

    addDensityCloud(world, node, currentRadius, baseRadius);
    if (displayOptions.showLabels && !node.context) {
      const label = makeWorldLabel(node.name, node.color, node.count);
      const labelRadius = Math.min(baseRadius * .97, currentRadius + .18);
      label.position.copy(direction).multiplyScalar(labelRadius);
      label.position.y += .14;
      world.add(label);
    }
  });

  if (displayOptions.showRelations) {
    const mainNodes = nodes.filter((node) => !node.context);
    mainNodes.forEach((node, index) => {
      const next = mainNodes[index + 1];
      if (!next || (resolvedViewLevel() !== 'genre' && next.genre !== node.genre)) return;
      const start = node.direction.clone().multiplyScalar(rankRadius(node.currentRank, baseRadius));
      const end = next.direction.clone().multiplyScalar(rankRadius(next.currentRank, baseRadius));
      const mid = start.clone().add(end).multiplyScalar(.38);
      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      world.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(38)), new THREE.LineBasicMaterial({ color: node.color, transparent: true, opacity: .26, depthWrite: false })));
    });
  }
  if (grow) growthStartedAt = performance.now();
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
renderer.domElement.addEventListener('click', (event) => {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(clickable, false)[0];
  if (!hit) return;
  const { nodeType, itemId, genre, subcategory } = hit.object.userData;
  if (nodeType === 'genre') {
    focusGenre = genre;
    focusCategory = null;
    selectedId = null;
    viewLevel = 'auto';
  } else if (nodeType === 'category') {
    focusGenre = genre;
    focusCategory = subcategory;
    selectedId = null;
    viewLevel = 'auto';
  } else if (nodeType === 'knowledge' && itemId) {
    focusGenre = genre;
    focusCategory = subcategory;
    selectedId = itemId;
  } else {
    return;
  }
  saveDisplayState();
  refreshUI(false);
});

function resizeRenderer() {
  const width = elements.canvas.clientWidth;
  const height = elements.canvas.clientHeight;
  if (!width || !height) return;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resizeRenderer).observe(elements.canvas);
window.addEventListener('resize', resizeRenderer);

function animate(now) {
  if (world) {
    const age = growthStartedAt ? Math.min(1, (now - growthStartedAt) / 1050) : 1;
    const pulse = age < 1 ? Math.sin(age * Math.PI) * .065 : 0;
    world.scale.setScalar(1 + pulse);
    if (age >= 1) growthStartedAt = 0;
  }
  stars.rotation.y += .000045;
  controls.update(1 / 60);
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

resizeRenderer();
refreshUI(false);
requestAnimationFrame(animate);
initializeBackend();

const modelContext = document.modelContext;
if (modelContext?.registerTool) {
  const lifecycle = new AbortController();
  try {
    Promise.resolve(modelContext.registerTool({
      name: 'add_knowledge_item',
      title: '知識項目を追加',
      description: '現在表示している知識世界へ、新しい学習項目と現在・目標ランクを追加します。',
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string', minLength: 1 },
          description: { type: 'string' },
          category: { type: 'string', minLength: 1 },
          subcategory: { type: 'string' },
          currentRank: { type: 'integer', minimum: 1, maximum: 5 },
          targetRank: { type: 'integer', minimum: 1, maximum: 5 },
        },
        required: ['name', 'category', 'currentRank', 'targetRank'],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, untrustedContentHint: false },
      execute(input) {
        const name = typeof input?.name === 'string' ? input.name.trim() : '';
        const category = input?.category;
        const currentRank = Number(input?.currentRank);
        const targetRank = Number(input?.targetRank);
        if (!name || typeof category !== 'string' || !category.trim() || !Number.isInteger(currentRank) || !Number.isInteger(targetRank) || currentRank < 1 || currentRank > 5 || targetRank < 1 || targetRank > 5) {
          throw new Error('入力内容が知識項目の形式と一致しません。');
        }
        const id = `${Date.now()}-${name}`;
        items.push({
          id,
          name,
          description: typeof input.description === 'string' && input.description.trim() ? input.description.trim() : `${name}について学ぶ`,
          category: category.trim(),
          subcategory: typeof input.subcategory === 'string' && input.subcategory.trim() ? input.subcategory.trim() : defaultSubcategory({ category: category.trim() }),
          currentRank,
          targetRank,
          direction: directionForIndex(items.length + 3),
          color: colorForCategory(category.trim()),
        });
        selectedId = id;
        saveItems();
        refreshUI(true);
        return { id, name, status: 'added' };
      },
    }, { signal: lifecycle.signal })).catch(() => {});
  } catch {
    // WebMCP非対応環境では通常のGUIだけを利用する。
  }
}
