document.addEventListener('DOMContentLoaded', () => {
    console.log('Design Planning Team Dashboard Initialized');

    // --- Data Management ---
    const DB_KEY = 'DESIGN_TEAM_TASKS_V3';
    let tempParsedTasks = [];
    let selectedMember = 'UX-정은혜';
    let currentActiveMonth = new Date().getMonth() + 1; // Auto-detect current month (April)
    const currentYear = new Date().getFullYear();

    function getTasks() {
        const stored = localStorage.getItem(DB_KEY);
        return stored ? JSON.parse(stored) : [];
    }

    function saveTasks(tasks) {
        localStorage.setItem(DB_KEY, JSON.stringify(tasks));
        render();
    }

    // --- Modal & UI ---
    const modal = document.getElementById('workEntryModal');
    const openBtn = document.getElementById('openModalBtn');
    const closeBtn = document.getElementById('closeModal');
    const bulkPasteArea = document.getElementById('bulkPasteArea');
    const processBatchBtn = document.getElementById('processBatch');
    const saveAllBtn = document.getElementById('saveToDashboard');
    const clearBtn = document.getElementById('clearHistory');
    const smartTableBody = document.getElementById('smartTableBody');
    const memberButtons = document.querySelectorAll('.btn-member');
    
    // Month Navigation
    const prevMonthBtn = document.getElementById('prevMonth');
    const nextMonthBtn = document.getElementById('nextMonth');
    const monthDisplay = document.getElementById('currentMonthDisplay');

    openBtn.onclick = () => { modal.style.display = 'flex'; updateSmartTable(); };
    closeBtn.onclick = () => { modal.style.display = 'none'; };
    window.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };

    memberButtons.forEach(btn => {
        btn.onclick = () => {
            selectedMember = btn.dataset.member;
            memberButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            
            // Clear current temp data when switching members
            tempParsedTasks = [];
            bulkPasteArea.value = '';
            updateSmartTable(); // Refresh table to show this specific member's history
        };
    });

    // Month Navigation Logic
    prevMonthBtn.onclick = () => {
        currentActiveMonth = currentActiveMonth === 1 ? 12 : currentActiveMonth - 1;
        updateMonthUI();
    };
    nextMonthBtn.onclick = () => {
        currentActiveMonth = currentActiveMonth === 12 ? 1 : currentActiveMonth + 1;
        updateMonthUI();
    };

    function updateMonthUI() {
        monthDisplay.textContent = `${currentActiveMonth}월`;
        tempParsedTasks = []; // Clear current preview on month change
        updateSmartTable();
        render(); // Update map visualization for the selected month
        updateDynamicHeader(); // Update the main dashboard title
        updateHistoryLog(); // Synchronize history log
    }

    // --- Parsing Logic ---
    processBatchBtn.onclick = () => {
        const rawText = bulkPasteArea.value.trim();
        if (!rawText) return alert('텍스트를 붙여넣어 주세요!');
        const lines = rawText.split('\n');
        tempParsedTasks = [];
        const monthStr = String(currentActiveMonth).padStart(2, '0');
        const parserBaseDate = `${currentYear}-${monthStr}`;

        lines.forEach(line => {
            // Exclude "휴가" (Vacation) entries
            if (line.includes('휴가')) return;

            const dateMatch = line.match(/^(\d{2})일/);
            if (!dateMatch) return;
            const day = dateMatch[1];
            const fullDate = `${parserBaseDate}-${day}`;
            const parts = line.split(/\t|\s{2,}/).map(p => p.trim()).filter(p => p);
            if (parts.length >= 4) {
                const startTime = parts[1].includes(':') ? parts[1] : '08:30';
                const projectCode = parts.find(p => p.includes('['));
                const detail = parts[parts.length - 1];
                tempParsedTasks.push({
                    date: fullDate, start: startTime, hours: '2.5',
                    project: projectCode || '[BG-00-공통-20] 공통',
                    detail: detail, sheet: selectedMember
                });
            }
        });
        updateSmartTable(true);
    };

    saveAllBtn.onclick = () => {
        if (tempParsedTasks.length === 0) return alert('반영할 데이터가 없습니다.');
        
        let allTasks = getTasks();
        let addedCount = 0;

        tempParsedTasks.forEach(newTask => {
            // Check for exact duplicates (same date, same person, same detail)
            const isDuplicate = allTasks.some(oldTask => 
                oldTask.date === newTask.date && 
                oldTask.sheet === newTask.sheet && 
                oldTask.detail === newTask.detail
            );

            if (!isDuplicate) {
                allTasks.unshift(newTask); // Add to the beginning
                addedCount++;
            }
        });

        if (addedCount > 0) {
            saveTasks(allTasks);
            alert(`${addedCount}건의 새로운 업무가 대시보드에 반영되었습니다.`);
        } else {
            alert('이미 반영된 데이터입니다 (중복 제외).');
        }

        // Clean up and close modal
        tempParsedTasks = [];
        bulkPasteArea.value = '';
        updateSmartTable();
        modal.style.display = 'none';
        
        // Refresh visualization and history
        render();
        updateHistoryLog();
    };

    clearBtn.onclick = () => {
        if (confirm('모든 히스토리를 초기화하시겠습니까?')) {
            localStorage.setItem(DB_KEY, JSON.stringify([]));
            render(); updateSmartTable();
        }
    };

    function updateSmartTable(isTemp = false) {
        let tasks = isTemp ? tempParsedTasks : getTasks();
        
        const monthStr = String(currentActiveMonth).padStart(2, '0');
        const filterPrefix = `${currentYear}-${monthStr}`;
        
        if (!isTemp) {
            // Filter by BOTH month AND selected member for history view
            tasks = tasks.filter(t => t.date.startsWith(filterPrefix) && t.sheet === selectedMember);
        }

        smartTableBody.innerHTML = '';
        tasks.slice(0, 30).forEach(t => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${t.date}</td>
                <td>${t.start}</td>
                <td style="color:var(--accent-blue)">${t.project}</td>
                <td>${t.detail}</td>
                <td><span class="badge" style="background:rgba(255,255,255,0.05)">${t.sheet}</span></td>
                <td><span style="color:var(--accent-green)">✔ 저장됨</span></td>
            `;
            smartTableBody.appendChild(tr);
        });
    }

    // --- Visualization Core (Zoom, Pan, Drag Restored) ---
    const nodeMap = document.getElementById('nodeMap');
    const zoomWrapper = document.getElementById('zoomWrapper');
    const lineContainer = document.getElementById('dynamicLines');
    
    let isDragging = false, currentNode = null;
    let isPanning = false;
    let startMouse = { x: 0, y: 0 }, startPos = { x: 0, y: 0 };
    let panPos = { x: 0, y: 0 }, startPan = { x: 0, y: 0 };
    let childStarts = [];
    let currentScale = 1;

    // Zoom Logic
    nodeMap.addEventListener('wheel', (e) => {
        e.preventDefault();
        const delta = e.deltaY > 0 ? -0.05 : 0.05;
        currentScale = Math.min(Math.max(0.15, currentScale + delta), 4);
        updateTransform();
    }, { passive: false });

    function updateTransform() {
        zoomWrapper.style.transform = `translate(calc(-50% + ${panPos.x}px), calc(-50% + ${panPos.y}px)) scale(${currentScale})`;
    }

    // Pan & Drag Start
    nodeMap.addEventListener('mousedown', (e) => {
        if (e.button === 1) { // Middle Click for Panning
            e.preventDefault();
            isPanning = true;
            startPan = { x: e.clientX - panPos.x, y: e.clientY - panPos.y };
            nodeMap.style.cursor = 'move';
            return;
        }
        const target = e.target.closest('.node, .draggable-tag');
        if (target) {
            e.preventDefault();
            isDragging = true; currentNode = target;
            startMouse = { x: e.clientX, y: e.clientY };
            startPos = { x: parseFloat(target.style.left), y: parseFloat(target.style.top) };
            target.style.transition = 'none';
            childStarts = [];
            if (target.classList.contains('node')) {
                const myKey = Array.from(target.classList).find(c => c.startsWith('node-'));
                document.querySelectorAll(`.draggable-tag[data-parent="${myKey}"]`).forEach(tag => {
                    childStarts.push({ el: tag, x: parseFloat(tag.style.left), y: parseFloat(tag.style.top) });
                    tag.style.transition = 'none';
                });
            }
        }
    });

    // Move Logic
    window.addEventListener('mousemove', (e) => {
        if (isPanning) {
            panPos.x = e.clientX - startPan.x;
            panPos.y = e.clientY - startPan.y;
            updateTransform(); return;
        }
        if (!isDragging || !currentNode) return;
        const wr = zoomWrapper.getBoundingClientRect();
        const dx = ((e.clientX - startMouse.x) / wr.width) * 100;
        const dy = ((e.clientY - startMouse.y) / wr.height) * 100;
        currentNode.style.left = (startPos.x + dx) + '%';
        currentNode.style.top = (startPos.y + dy) + '%';
        childStarts.forEach(c => {
            c.el.style.left = (c.x + dx) + '%';
            c.el.style.top = (c.y + dy) + '%';
        });
        updateAllConnections();
    });

    window.addEventListener('mouseup', () => {
        if (isPanning) { isPanning = false; nodeMap.style.cursor = 'default'; }
        if (isDragging && currentNode) {
            currentNode.style.transition = 'all 0.3s ease';
            childStarts.forEach(c => c.el.style.transition = 'all 0.3s ease');
        }
        isDragging = false; currentNode = null;
    });

    function render() {
        let tasks = getTasks();
        
        // Filter tasks for the visualization by currently selected month
        const monthStr = String(currentActiveMonth).padStart(2, '0');
        const filterPrefix = `${currentYear}-${monthStr}`;
        tasks = tasks.filter(t => t.date.startsWith(filterPrefix));

        const cells = { 'node-edit': { p: [], c: 0 }, 'node-video': { p: [], c: 0 }, 'node-web': { p: [], c: 0 } };
        tasks.forEach(t => {
            // Skip "휴가" entries in visualization
            if (t.project.includes('휴가') || t.detail.includes('휴가')) return;

            const sheet = t.sheet || ''; let k = '';
            if (sheet.startsWith('편집')) k = 'node-edit';
            else if (sheet.startsWith('영상')) k = 'node-video';
            else if (sheet.startsWith('UX')) k = 'node-web';
            if (k) {
                const name = t.project.split(']')[1]?.trim() || t.project;
                if (!cells[k].p.some(p => p.name === name)) cells[k].p.push({ name });
                cells[k].c++;
            }
        });
        document.querySelectorAll('.dynamic-tag').forEach(t => t.remove());
        Object.keys(cells).forEach(key => {
            const node = document.querySelector(`.${key}`);
            if (!node) return;
            // Removed task count display as requested
            const nx = parseFloat(node.style.left), ny = parseFloat(node.style.top);
            // Increased limit to 12 to show more projects
            cells[key].p.slice(0, 12).forEach((p, i) => {
                const tag = document.createElement('div');
                tag.className = 'task-tag dynamic-tag draggable-tag';
                tag.dataset.parent = key;
                tag.dataset.projectName = p.name; // Store for click handler
                const angle = (i * 60) * (Math.PI / 180);
                tag.style.left = (nx + Math.cos(angle) * 8) + '%';
                tag.style.top = (ny + Math.sin(angle) * 8) + '%';
                tag.textContent = p.name;
                
                // Add click listener to show history
                tag.onclick = (e) => {
                    e.stopPropagation();
                    updateHistoryLog(p.name);
                };
                
                zoomWrapper.appendChild(tag);
            });
        });
        updateAllConnections();
    }

    function updateAllConnections() {
        if (!lineContainer) return; lineContainer.innerHTML = '';
        const colors = { 'node-edit': '#a55eea', 'node-video': '#20bf6b', 'node-web': '#4a90e2' };
        document.querySelectorAll('.draggable-tag').forEach(tag => {
            const pk = tag.dataset.parent; const pn = document.querySelector(`.${pk}`);
            if (!pn) return;
            const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
            line.setAttribute('x1', pn.style.left); line.setAttribute('y1', pn.style.top);
            line.setAttribute('x2', tag.style.left); line.setAttribute('y2', tag.style.top);
            line.setAttribute('stroke', colors[pk]); line.setAttribute('stroke-dasharray', '4 4');
            line.setAttribute('style', 'opacity: 0.3; stroke-width: 1.5px;');
            lineContainer.appendChild(line);
        });
    }

    // --- Dynamic Header Logic ---
    function getWeekOfMonth(date) {
        const day = date.getDate();
        return Math.ceil(day / 7);
    }

    function updateDynamicHeader() {
        const header = document.getElementById('mainVisualHeader');
        if (!header) return;
        const now = new Date();
        const currentMonth = now.getMonth() + 1;
        const week = getWeekOfMonth(now);
        
        const displayMonth = currentActiveMonth;
        
        if (displayMonth === currentMonth) {
            // Current month: Show week and progress status
            header.textContent = `${displayMonth}월 ${week}주차 업무 분석 및 진행 현황`;
        } else {
            // Past months: Show simple analysis summary
            header.textContent = `${displayMonth}월 업무 분석`;
        }
    }

    render();
    updateMonthUI(); // Synchronize all UI elements with current month on load
    // --- History Log Logic ---
    function updateHistoryLog(projectName = null) {
        const container = document.getElementById('historyLogContainer');
        const title = document.getElementById('historyTitle');
        if (!container || !title) return;

        let tasks = getTasks();
        const monthStr = String(currentActiveMonth).padStart(2, '0');
        const filterPrefix = `${currentYear}-${monthStr}`;
        tasks = tasks.filter(t => t.date.startsWith(filterPrefix));

        container.innerHTML = '';

        if (!projectName) {
            title.textContent = '주요 업무 내용';
            // Group by Cell and find major tasks
            const cellTasks = { 'UX': [], '편집': [], '영상': [], '팀장': [] };
            const cellClasses = { 'UX': 'ux', '편집': 'edit', '영상': 'video', '팀장': 'leader' };
            
            tasks.forEach(t => {
                let matched = false;
                for (let c in cellTasks) {
                    if (t.sheet.startsWith(c)) {
                        const name = t.project.split(']')[1]?.trim() || t.project;
                        if (!cellTasks[c].includes(name)) cellTasks[c].push(name);
                        matched = true;
                        break;
                    }
                }
                if (!matched) {
                    const name = t.project.split(']')[1]?.trim() || t.project;
                    if (!cellTasks['팀장'].includes(name)) cellTasks['팀장'].push(name);
                }
            });

            for (let c in cellTasks) {
                if (cellTasks[c].length > 0) {
                    const group = document.createElement('div');
                    group.className = `history-group ${cellClasses[c] || ''}`;
                    group.innerHTML = `<div class="cell-label">${c} 셀 주요 업무</div>`;
                    cellTasks[c].slice(0, 3).forEach(name => {
                        const item = document.createElement('div');
                        item.className = 'log-item';
                        item.innerHTML = `<span class="log-msg">${name}</span>`;
                        item.onclick = () => updateHistoryLog(name);
                        group.appendChild(item);
                    });
                    container.appendChild(group);
                }
            }
        } else {
            title.textContent = `[${projectName}] 작업 히스토리`;
            const projectTasks = tasks.filter(t => t.project.includes(projectName));
            if (projectTasks.length === 0) {
                container.innerHTML = '<div class="log-item">해당 데이터가 없습니다.</div>';
            } else {
                projectTasks.sort((a, b) => new Date(b.date) - new Date(a.date));
                projectTasks.forEach(t => {
                    const item = document.createElement('div');
                    item.className = 'log-item';
                    item.innerHTML = `
                        <span class="log-date">${t.date.split('-').slice(1).join('-')}</span>
                        <span class="log-msg">${t.detail}</span>
                    `;
                    container.appendChild(item);
                });
            }
            // Add a back button
            const backBtn = document.createElement('button');
            backBtn.className = 'btn-mini-add';
            backBtn.style.marginTop = '1rem';
            backBtn.textContent = '전체 보기';
            backBtn.onclick = () => updateHistoryLog();
            container.appendChild(backBtn);
        }
    }

    const addHistoryBtn = document.getElementById('addHistoryBtn');
    if (addHistoryBtn) {
        addHistoryBtn.onclick = () => {
            const msg = prompt('중요 이슈 또는 히스토리를 입력하세요:');
            if (msg) {
                const tasks = getTasks();
                const now = new Date();
                tasks.push({
                    date: `${currentYear}-${String(currentActiveMonth).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
                    project: '[ISSUE] 중요 사항',
                    detail: msg,
                    sheet: '공통'
                });
                saveTasks(tasks);
                updateHistoryLog();
            }
        };
    }

    updateDynamicHeader();
    updateHistoryLog(); 

    setInterval(() => { 
        document.querySelector('.time-stamp').textContent = new Date().toLocaleString(); 
    }, 1000);
});
