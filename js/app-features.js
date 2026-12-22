// app-features.js — extracted from app.js
// Part of Hausi's Pokemon TCG Analysis


        // ==================== DECK COMPARISON FEATURE ====================

        let currentDeckSource = null;

        async function openDeckCompare(source) {
            currentDeckSource = source;
            
            // Ensure cards database is loaded before allowing comparison
            if (!window.allCardsDatabase || window.allCardsDatabase.length === 0) {
                devLog('[Deck Compare] Loading cards database...');
                document.getElementById('deckCompareModal').style.display = 'flex';
                if (window.HintergrundSperre) window.HintergrundSperre.sperren('deckvergleich');
                document.getElementById('deckCompareResult').innerHTML = '<div class="loading">Loading card database...</div>';
                document.getElementById('deckCompareResult').classList.remove('d-none');
                
                try {
                    await loadAllCardsDatabase();
                    devLog('[Deck Compare] Database loaded successfully');
                    document.getElementById('deckCompareResult').classList.add('d-none');
                } catch (error) {
                    console.error('[Deck Compare] Failed to load database:', error);
                    document.getElementById('deckCompareResult').innerHTML = '<div class="error">Error loading card database</div>';
                    return;
                }
            }
            
            // Load saved decks into dropdown
            const savedDeckSelect = document.getElementById('savedDeckSelect');
            if (savedDeckSelect) {
                savedDeckSelect.innerHTML = '<option value="">' + escapeHtml(t('compare.selectDefault')) + '</option>';
                
                if (window.userDecks && window.userDecks.length > 0) {
                    window.userDecks.forEach(deck => {
                        const totalCards = deck.totalCards || Object.values(deck.cards || {}).reduce((sum, count) => sum + count, 0);
                        const option = document.createElement('option');
                        option.value = deck.id;
                        option.textContent = `${deck.name} (${totalCards} ${getLang() === 'de' ? 'Karten' : 'cards'} · ${deck.archetype || 'Custom'})`;
                        savedDeckSelect.appendChild(option);
                    });
                } else {
                    const option = document.createElement('option');
                    option.value = '';
                    // Befund C (30.08.2026): feste englische Leerzeile im
                    // Auswahlfeld des Deck-Vergleichs.
                    option.textContent = t('deckCompare.noSavedDecks');
                    option.disabled = true;
                    savedDeckSelect.appendChild(option);
                }
            }
            
            document.getElementById('deckCompareModal').style.display = 'flex';
            if (window.HintergrundSperre) window.HintergrundSperre.sperren('deckvergleich');
            document.getElementById('oldDeckListInput').value = '';
            document.getElementById('deckCompareResult').classList.add('d-none');
        }

        function closeDeckCompare() {
            document.getElementById('deckCompareModal').style.display = 'none';
            if (window.HintergrundSperre) window.HintergrundSperre.freigeben('deckvergleich');
            currentDeckSource = null;
        }
        
        // Compare with own saved deck
        async function compareWithSavedDeck() {
            const savedDeckSelect = document.getElementById('savedDeckSelect');
            const selectedDeckId = savedDeckSelect.value;
            
            if (!selectedDeckId) {
                showToast(t('toast.pickSavedDeck'), 'warning');
                return;
            }
            
            if (!currentDeckSource) {
                showToast(t('toast.noDeckSource'), 'error');
                return;
            }
            
            // Check if card database is loaded
            if (!cardsBySetNumberMap || Object.keys(cardsBySetNumberMap).length === 0) {
                console.error('[compareWithSavedDeck] ERROR: cardsBySetNumberMap not loaded!');
                showToast(t('toast.cardsNotLoadedWait'), 'warning');
                return;
            }
            
            // Get selected saved deck
            const savedDeck = window.userDecks.find(d => d.id === selectedDeckId);
            if (!savedDeck) {
                showToast(t('toast.savedDeckMissing'), 'error');
                return;
            }
            
            devLog('[compareWithSavedDeck] Comparing with saved deck:', savedDeck.name);
            
            // Convert saved deck to "old deck" format (same as parseDeckList output)
            // Deck format: "CardName (SET NUMBER)" with exact prints preserved
            const oldDeck = [];
            for (const [deckKey, count] of Object.entries(savedDeck.cards || {})) {
                // Key format: "CardName (SET NUMBER)" or just "CardName"
                const match = deckKey.match(/^(.+?)\s+\(([A-Z0-9]+)\s+(\d+)\)$/);
                if (match) {
                    const cardName = match[1];
                    const setCode = match[2];
                    const setNumber = match[3];
                    oldDeck.push({
                        count: count,
                        name: cardName,
                        set: setCode,
                        number: setNumber,
                        key: `${setCode}-${setNumber}`
                    });
                } else {
                    // No set info available (old format or plain name), just use card name
                    oldDeck.push({
                        count: count,
                        name: deckKey,
                        set: null,
                        number: null,
                        key: deckKey
                    });
                }
            }
            
            devLog('[compareWithSavedDeck] Old deck (saved) parsed:', oldDeck);
            
            // Get current deck and convert to same format
            const deckMap = currentDeckSource === 'cityLeague' ? window.cityLeagueDeck :
                           currentDeckSource === 'currentMeta' ? window.currentMetaDeck :
                           window.pastMetaDeck;
            
            if (!deckMap || Object.keys(deckMap).length === 0) {
                showToast(t('toast.deckEmpty'), 'warning');
                return;
            }
            
            const currentDeck = [];
            for (const [key, count] of Object.entries(deckMap)) {
                // Key format: "CardName (SET NUMBER)" or just "CardName"
                const match = key.match(/^(.+?)\s+\(([A-Z0-9]+)\s+(\d+)\)$/);
                if (match) {
                    const cardName = match[1];
                    const setCode = match[2];
                    const setNumber = match[3];
                    currentDeck.push({
                        count: count,
                        name: cardName,
                        set: setCode,
                        number: setNumber,
                        key: `${setCode}-${setNumber}`
                    });
                } else {
                    // No set info available, just use card name
                    currentDeck.push({
                        count: count,
                        name: key,
                        set: null,
                        number: null,
                        key: key
                    });
                }
            }
            devLog('[compareWithSavedDeck] Current deck parsed:', currentDeck);
            
            // Perform comparison using the same logic as compareDeckLists
            performDeckComparison(oldDeck, currentDeck, savedDeck.name);
        }
        
        // Common comparison logic (extracted from compareDeckLists)
        function performDeckComparison(oldDeck, currentDeck, oldDeckName = 'Old Deck') {
            // Track which cards in current deck have been matched
            const currentDeckMatched = new Array(currentDeck.length).fill(false);
            
            // Collect ALL cards to display (current deck + removed cards)
            const allDisplayCards = [];
            
            // Process old deck cards to find matches and changes
            for (const oldCard of oldDeck) {
                // Try to find matching card in current deck
                let bestMatch = null;
                let bestMatchIndex = -1;
                
                // First: Try exact match (same set + number)
                for (let i = 0; i < currentDeck.length; i++) {
                    if (currentDeckMatched[i]) continue;
                    const newCard = currentDeck[i];
                    if (oldCard.set === newCard.set && oldCard.number === newCard.number) {
                        bestMatch = newCard;
                        bestMatchIndex = i;
                        break;
                    }
                }
                
                // Second: Try international print match
                if (!bestMatch && oldCard.set && oldCard.number) {
                    for (let i = 0; i < currentDeck.length; i++) {
                        if (currentDeckMatched[i]) continue;
                        const newCard = currentDeck[i];
                        if (newCard.set && newCard.number && 
                            areSameInternationalPrint(oldCard.set, oldCard.number, newCard.set, newCard.number)) {
                            bestMatch = newCard;
                            bestMatchIndex = i;
                            break;
                        }
                    }
                }
                
                // Third: Try base card name match (e.g. Boss's Orders PAL vs BRS)
                if (!bestMatch) {
                    const oldBase = getStrictBaseCardName(oldCard.name);
                    for (let i = 0; i < currentDeck.length; i++) {
                        if (currentDeckMatched[i]) continue;
                        const newCard = currentDeck[i];
                        if (oldBase && getStrictBaseCardName(newCard.name).toLowerCase() === oldBase.toLowerCase()) {
                            bestMatch = newCard;
                            bestMatchIndex = i;
                            break;
                        }
                    }
                }
                
                if (bestMatch) {
                    // Card found in new deck - mark as matched
                    currentDeckMatched[bestMatchIndex] = true;
                } else {
                    // Card not found in new deck = removed (will be displayed)
                    allDisplayCards.push({
                        name: oldCard.name,
                        set: oldCard.set,
                        number: oldCard.number,
                        oldCount: oldCard.count,
                        newCount: 0,
                        changeType: 'removed'
                    });
                }
            }
            
            // Add ALL current deck cards (matched or new)
            for (let i = 0; i < currentDeck.length; i++) {
                const newCard = currentDeck[i];
                
                // Find if this card existed in old deck
                let oldCard = null;
                for (const old of oldDeck) {
                    if (old.set === newCard.set && old.number === newCard.number) {
                        oldCard = old;
                        break;
                    }
                    // Also check international prints
                    if (!oldCard && old.set && old.number && newCard.set && newCard.number &&
                        areSameInternationalPrint(old.set, old.number, newCard.set, newCard.number)) {
                        oldCard = old;
                        break;
                    }
                    // Also check base card name (e.g. Boss's Orders PAL vs BRS)
                    if (!oldCard) {
                        const oldBase = getStrictBaseCardName(old.name);
                        const newBase = getStrictBaseCardName(newCard.name);
                        if (oldBase && newBase && oldBase.toLowerCase() === newBase.toLowerCase()) {
                            oldCard = old;
                            break;
                        }
                    }
                }
                
                if (oldCard) {
                    // Card existed in old deck
                    if (oldCard.count !== newCard.count) {
                        // Count changed
                        allDisplayCards.push({
                            name: newCard.name,
                            set: newCard.set,
                            number: newCard.number,
                            oldCount: oldCard.count,
                            newCount: newCard.count,
                            changeType: 'changed'
                        });
                    } else {
                        // No change
                        allDisplayCards.push({
                            name: newCard.name,
                            set: newCard.set,
                            number: newCard.number,
                            oldCount: oldCard.count,
                            newCount: newCard.count,
                            changeType: 'unchanged'
                        });
                    }
                } else if (!currentDeckMatched[i]) {
                    // New card (not matched by old deck)
                    allDisplayCards.push({
                        name: newCard.name,
                        set: newCard.set,
                        number: newCard.number,
                        oldCount: 0,
                        newCount: newCard.count,
                        changeType: 'new'
                    });
                }
            }
            
            // Sort by change type, then by card name
            allDisplayCards.sort((a, b) => {
                const typeOrder = { 'removed': 1, 'new': 2, 'changed': 3, 'unchanged': 4 };
                if (typeOrder[a.changeType] !== typeOrder[b.changeType]) {
                    return typeOrder[a.changeType] - typeOrder[b.changeType];
                }
                return a.name.localeCompare(b.name);
            });
            
            // Display results
            displayComparisonResults(allDisplayCards, oldDeckName);
        }
        
        // Display comparison results
        function displayComparisonResults(allDisplayCards, oldDeckName) {
            window.lastDeckComparisonCards = Array.isArray(allDisplayCards) ? allDisplayCards : [];
            const resultDiv = document.getElementById('deckCompareResult');
            resultDiv.classList.remove('d-none');
            
            // Count statistics
            const removed = allDisplayCards.filter(c => c.changeType === 'removed');
            const added = allDisplayCards.filter(c => c.changeType === 'new');
            const changed = allDisplayCards.filter(c => c.changeType === 'changed');
            const unchanged = allDisplayCards.filter(c => c.changeType === 'unchanged');
            
            let html = `
                <div id="deckCompareContent">
                <div style="background: linear-gradient(135deg, var(--solid-info) 0%, #764ba2 100%); padding: 12px 16px; border-radius: 10px; margin-bottom: 12px; color: white;">
                    <div style="display:flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
                        <h3 style="margin: 0; font-size: 1.1em;">${oldDeckName} vs ${t('compare.currentDeck')}</h3>
                        <div style="display: flex; gap: 6px;">
                            <button onclick="openCompareScreenshotModal()" style="border: none; border-radius: 6px; padding: 6px 10px; background: rgba(255,255,255,0.25); color: white; font-weight: 600; cursor: pointer; font-size: 0.85em;" title="${escapeHtml(t('compare.shareTitle'))}">${t('compare.share')}</button>
                            <button onclick="addComparisonNewCardsToProxy()" style="border: none; border-radius: 6px; padding: 6px 10px; background: var(--solid-bad); color: white; font-weight: 600; cursor: pointer; font-size: 0.85em;">${t('compare.proxyNew')}</button>
                        </div>
                    </div>
                    <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-top: 10px;">
                        <div style="background: rgba(255,255,255,0.2); padding: 6px; border-radius: 6px; text-align: center;">
                            <div style="font-size: 1.5em; font-weight: bold;">${removed.length}</div>
                            <div style="font-size: 0.75em; opacity: 0.9;">${t('compare.removed')}</div>
                        </div>
                        <div style="background: rgba(255,255,255,0.2); padding: 6px; border-radius: 6px; text-align: center;">
                            <div style="font-size: 1.5em; font-weight: bold;">${added.length}</div>
                            <div style="font-size: 0.75em; opacity: 0.9;">${t('compare.added')}</div>
                        </div>
                        <div style="background: rgba(255,255,255,0.2); padding: 6px; border-radius: 6px; text-align: center;">
                            <div style="font-size: 1.5em; font-weight: bold;">${changed.length}</div>
                            <div style="font-size: 0.75em; opacity: 0.9;">${t('compare.changed')}</div>
                        </div>
                        <div style="background: rgba(255,255,255,0.2); padding: 6px; border-radius: 6px; text-align: center;">
                            <div style="font-size: 1.5em; font-weight: bold;">${unchanged.length}</div>
                            <div style="font-size: 0.75em; opacity: 0.9;">${t('compare.unchanged')}</div>
                        </div>
                    </div>
                </div>
            `;
            
            // Display cards grouped by change type (compact layout)
            const groups = [
                { type: 'removed', title: t('compare.removed'), color: '#e74c3c', cards: removed },
                { type: 'new', title: t('compare.added'), color: '#27ae60', cards: added },
                { type: 'changed', title: t('compare.changed'), color: '#f39c12', cards: changed },
                { type: 'unchanged', title: t('compare.unchanged'), color: '#95a5a6', cards: unchanged }
            ];
            
            groups.forEach(group => {
                if (group.cards.length > 0) {
                    html += `
                        <div style="margin-bottom: 10px;">
                            <h4 style="background: ${group.color}; color: white; padding: 6px 12px; border-radius: 6px; margin: 0 0 6px 0; font-size: 0.95em;">${group.title} (${group.cards.length})</h4>
                            <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 6px;">
                    `;
                    
                    group.cards.forEach(card => {
                        const countDisplay = group.type === 'removed' ? `${card.oldCount} → 0` :
                                           group.type === 'new' ? `0 → ${card.newCount}` :
                                           group.type === 'changed' ? `${card.oldCount} → ${card.newCount}` :
                                           `${card.newCount}x`;
                        const cardNameEscaped = escapeHtmlAttr(escapeJsStr(card.name || ''));
                        const cardSetEscaped = escapeHtmlAttr(escapeJsStr(card.set || ''));
                        const cardNumberEscaped = escapeHtmlAttr(escapeJsStr(card.number || ''));
                        
                        const cardData = cardsBySetNumberMap[`${card.set}-${card.number}`];
                        const imageUrl = cardData ? cardData.image_url : '';

                        // Only show proxy button for added cards or count-increased changes
                        const showProxy = group.type === 'new' || (group.type === 'changed' && card.newCount > card.oldCount);
                        const proxyCount = group.type === 'new' ? parseProxyCount(card.newCount, 1) : (card.newCount - card.oldCount);
                        const proxyBtn = showProxy
                            ? `<button onclick="addCardToProxy('${cardNameEscaped}', '${cardSetEscaped}', '${cardNumberEscaped}', ${proxyCount})" style="margin-top: 4px; border: none; border-radius: 4px; padding: 3px 6px; background: var(--solid-bad); color: white; font-weight: 600; cursor: pointer; width: 100%; font-size: 0.7em;">+Proxy</button>`
                            : '';
                        
                        html += `
                            <div style="background: white; border: 2px solid ${group.color}; border-radius: 6px; padding: 6px; text-align: center;">
                                ${imageUrl ? `<img src="${imageUrl}" alt="${card.name}" loading="lazy" decoding="async" style="width: 100%; border-radius: 4px; margin-bottom: 4px; aspect-ratio: 2.5/3.5; object-fit: cover;">` : `<div style="width:100%;aspect-ratio:2.5/3.5;background:#ddd;border-radius:4px;display:flex;align-items:center;justify-content:center;font-size:0.7em;color:#999;">${card.set} ${card.number}</div>`}
                                <div style="font-weight: 600; font-size: 0.75em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${card.name}">${card.name}</div>
                                <div style="font-size: 0.95em; font-weight: bold; color: ${group.color};">${countDisplay}</div>
                                ${proxyBtn}
                            </div>
                        `;
                    });
                    
                    html += `
                            </div>
                        </div>
                    `;
                }
            });

            html += `</div>`;
            
            resultDiv.innerHTML = html;
        }

        // ── Compare Screenshot Modal ─────────────────────────────
        async function openCompareScreenshotModal() {
            const cards = window.lastDeckComparisonCards;
            if (!cards || !cards.length) {
                showToast(t('share.noComparison') || 'No comparison to share', 'warning');
                return;
            }

            const modal = document.getElementById('shareImageModal');
            const preview = document.getElementById('shareImagePreview');
            const titleEl = document.getElementById('shareImageTitle');
            const shareBtn = document.getElementById('shareImageShareBtn');

            // Force modal above deck-compare overlay (z-10000)
            modal.style.zIndex = '11000';

            titleEl.textContent = t('share.deckCompareTitle') || 'Deck Compare';
            preview.innerHTML = '<p style="color:#888; font-size:1.1em;">' + (t('share.generatingImage') || 'Generating image…') + '</p>';
            window._shareImageBlob = null;
            window._shareImageTitle = 'Deck_Compare';

            modal.classList.add('show');
            // Dasselbe Fenster wie im Deckbauer, also derselbe Sperrname:
            // zweimal sperren zaehlt einmal, und ein Schliessen reicht.
            if (window.HintergrundSperre) window.HintergrundSperre.sperren('deck-teilen');

            // Show native share button only if supported
            const testBlob = new Blob(['test'], { type: 'image/png' });
            const testFile = new File([testBlob], 'test.png', { type: 'image/png' });
            if (shareBtn) shareBtn.style.display = (navigator.canShare && navigator.canShare({ files: [testFile] })) ? '' : 'none';

            try {
                const canvas = await _buildCompareCanvas(cards);

                preview.innerHTML = '';
                const img = document.createElement('img');
                img.src = canvas.toDataURL('image/png');
                img.alt = 'Deck Compare';
                img.style.cssText = 'max-width:100%; border-radius:8px; box-shadow:0 4px 20px rgba(0,0,0,0.3);';
                preview.appendChild(img);
                window._shareImageBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
            } catch (e) {
                console.error('Compare screenshot failed:', e);
                preview.innerHTML = '<p style="color:var(--tint-bad-ink);">' + (t('share.screenshotFailed') || 'Screenshot failed') + '</p>';
            }
        }

        /** Build a canvas image from comparison data (no html2canvas needed) */
        async function _buildCompareCanvas(allCards) {
            const groups = [
                { type: 'removed', title: t('compare.removed'), color: '#e74c3c', cards: allCards.filter(c => c.changeType === 'removed') },
                { type: 'new', title: t('compare.added'), color: '#27ae60', cards: allCards.filter(c => c.changeType === 'new') },
                { type: 'changed', title: t('compare.changed'), color: '#f39c12', cards: allCards.filter(c => c.changeType === 'changed') },
                { type: 'unchanged', title: t('compare.unchanged'), color: '#95a5a6', cards: allCards.filter(c => c.changeType === 'unchanged') }
            ].filter(g => g.cards.length > 0);

            const COLS = 6;
            const CARD_W = 120, CARD_H = 168, GAP = 8, PAD = 20;
            const HEADER_H = 70;     // top stats area
            const GRP_HEADER = 32;   // group title bar
            const LABEL_H = 32;      // name + count below card
            const FOOTER_H = 28;

            // Calculate total height
            let totalH = PAD + HEADER_H;
            groups.forEach(g => {
                const rows = Math.ceil(g.cards.length / COLS);
                totalH += GRP_HEADER + GAP + rows * (CARD_H + LABEL_H + GAP) + GAP;
            });
            totalH += FOOTER_H + PAD;

            const canvasW = PAD * 2 + COLS * CARD_W + (COLS - 1) * GAP;
            const canvas = document.createElement('canvas');
            canvas.width = canvasW;
            canvas.height = totalH;
            const ctx = canvas.getContext('2d');

            // roundRect polyfill
            if (!ctx.roundRect) {
                ctx.roundRect = function(x, y, w, h, r) {
                    if (typeof r === 'number') r = [r, r, r, r];
                    this.moveTo(x + r[0], y);
                    this.lineTo(x + w - r[1], y);
                    this.quadraticCurveTo(x + w, y, x + w, y + r[1]);
                    this.lineTo(x + w, y + h - r[2]);
                    this.quadraticCurveTo(x + w, y + h, x + w - r[2], y + h);
                    this.lineTo(x + r[3], y + h);
                    this.quadraticCurveTo(x, y + h, x, y + h - r[3]);
                    this.lineTo(x, y + r[0]);
                    this.quadraticCurveTo(x, y, x + r[0], y);
                    this.closePath();
                };
            }

            // Background
            const grad = ctx.createLinearGradient(0, 0, canvasW, totalH);
            grad.addColorStop(0, '#1a1a2e');
            grad.addColorStop(1, '#16213e');
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, canvasW, totalH);

            // Header stats bar
            const removed = allCards.filter(c => c.changeType === 'removed').length;
            const added = allCards.filter(c => c.changeType === 'new').length;
            const changed = allCards.filter(c => c.changeType === 'changed').length;
            const unchanged = allCards.filter(c => c.changeType === 'unchanged').length;

            ctx.fillStyle = '#fff';
            ctx.font = 'bold 22px system-ui, sans-serif';
            ctx.textBaseline = 'middle';
            ctx.fillText('Deck Compare', PAD, PAD + 18);

            const stats = [
                { label: '' + removed, color: '#e74c3c' },
                { label: '🆕 ' + added, color: '#27ae60' },
                { label: '' + changed, color: '#f39c12' },
                { label: '' + unchanged, color: '#95a5a6' }
            ];
            ctx.font = 'bold 14px system-ui, sans-serif';
            let sx = PAD;
            const sy = PAD + 48;
            stats.forEach(s => {
                const tw = ctx.measureText(s.label).width + 16;
                ctx.fillStyle = s.color;
                ctx.beginPath();
                ctx.roundRect(sx, sy - 12, tw, 24, 12);
                ctx.fill();
                ctx.fillStyle = '#fff';
                ctx.fillText(s.label, sx + 8, sy);
                sx += tw + 8;
            });

            // No image fetching — draw colored placeholder boxes for instant rendering
            const imageCache = {};

            // Draw groups
            let curY = PAD + HEADER_H;
            groups.forEach(group => {
                // Group header bar
                ctx.fillStyle = group.color;
                ctx.beginPath();
                ctx.roundRect(PAD, curY, canvasW - PAD * 2, GRP_HEADER, 6);
                ctx.fill();
                ctx.fillStyle = '#fff';
                ctx.font = 'bold 16px system-ui, sans-serif';
                ctx.textBaseline = 'middle';
                ctx.fillText(`${group.title} (${group.cards.length})`, PAD + 10, curY + GRP_HEADER / 2);
                curY += GRP_HEADER + GAP;

                // Cards
                group.cards.forEach((card, i) => {
                    const col = i % COLS;
                    const row = Math.floor(i / COLS);
                    const x = PAD + col * (CARD_W + GAP);
                    const y = curY + row * (CARD_H + LABEL_H + GAP);

                    // Card border
                    ctx.strokeStyle = group.color;
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.roundRect(x, y, CARD_W, CARD_H, 6);
                    ctx.stroke();

                    // Card bg
                    ctx.fillStyle = '#2a2a3e';
                    ctx.beginPath();
                    ctx.roundRect(x, y, CARD_W, CARD_H, 6);
                    ctx.fill();

                    const key = `${card.set}-${card.number}`;
                    const img = imageCache[key];
                    if (img) {
                        ctx.save();
                        ctx.beginPath();
                        ctx.roundRect(x, y, CARD_W, CARD_H, 6);
                        ctx.clip();
                        ctx.drawImage(img, x, y, CARD_W, CARD_H);
                        ctx.restore();
                    } else {
                        ctx.fillStyle = '#555';
                        ctx.font = '11px sans-serif';
                        ctx.textAlign = 'center';
                        ctx.fillText(card.set + ' ' + card.number, x + CARD_W / 2, y + CARD_H / 2);
                        ctx.textAlign = 'start';
                    }

                    // Count badge on card
                    const countText = group.type === 'removed' ? `${card.oldCount}→0` :
                                      group.type === 'new' ? `0→${card.newCount}` :
                                      group.type === 'changed' ? `${card.oldCount}→${card.newCount}` :
                                      `${card.newCount}x`;
                    ctx.font = 'bold 13px sans-serif';
                    const badgeW = ctx.measureText(countText).width + 10;
                    const bx = x + CARD_W - badgeW - 4;
                    const by = y + 4;
                    ctx.fillStyle = group.color;
                    ctx.beginPath();
                    ctx.roundRect(bx, by, badgeW, 20, 4);
                    ctx.fill();
                    ctx.fillStyle = '#fff';
                    ctx.textBaseline = 'middle';
                    ctx.textAlign = 'center';
                    ctx.fillText(countText, bx + badgeW / 2, by + 10);
                    ctx.textAlign = 'start';
                    ctx.textBaseline = 'alphabetic';

                    // Card name below
                    const nameY = y + CARD_H + 4;
                    ctx.fillStyle = '#ddd';
                    ctx.font = '11px system-ui, sans-serif';
                    const maxNameW = CARD_W;
                    let displayName = card.name || '';
                    while (ctx.measureText(displayName).width > maxNameW && displayName.length > 3) {
                        displayName = displayName.slice(0, -1);
                    }
                    if (displayName !== card.name) displayName += '…';
                    ctx.fillText(displayName, x, nameY + 10);
                });

                const rows = Math.ceil(group.cards.length / COLS);
                curY += rows * (CARD_H + LABEL_H + GAP) + GAP;
            });

            // Footer
            ctx.fillStyle = 'rgba(255,255,255,0.35)';
            ctx.font = '12px system-ui, sans-serif';
            ctx.textBaseline = 'bottom';
            ctx.fillText("Hausi's Pokemon TCG Analysis", PAD, totalH - 8);

            return canvas;
        }

        window.openCompareScreenshotModal = openCompareScreenshotModal;

        // ── Standalone Profile Compare ───────────────────────────
        function profileCompareDecklists() {
            const textA = document.getElementById('profileCompareListA')?.value?.trim();
            const textB = document.getElementById('profileCompareListB')?.value?.trim();
            const resultDiv = document.getElementById('profileCompareResult');

            if (!textA || !textB) {
                showToast(t('share.pasteBothDecks') || 'Please paste both decklists', 'warning');
                return;
            }

            const deckA = parseDeckList(textA);
            const deckB = parseDeckList(textB);

            if (deckA.length === 0 || deckB.length === 0) {
                showToast(t('share.couldNotParse') || 'Could not parse decklist(s)', 'error');
                return;
            }

            // Build comparison — BY CARD, not by print.
            //
            // This used to key on `${set}-${number}`, so the same card from a
            // different print counted as two different cards: one removed, one
            // added. Comparing two builds of the same deck a few weeks apart
            // then produced "everything removed, everything added", which is
            // just both lists written out and answers nothing. Measured on a
            // realistic pair: of 5 identical cards, exactly 1 was reported as
            // unchanged.
            //
            // Counts are summed per card, because a list may legitimately
            // split one card over two prints (2 Iono PAL + 2 Iono PAF = 4).
            function fold(entries) {
                const out = new Map();
                entries.forEach(c => {
                    const k = c.nameKey || normalizeDeckCardName(c.name);
                    const prev = out.get(k);
                    if (prev) {
                        prev.count += c.count;
                        if (c.set && !prev.prints.some(p => p.set === c.set && p.number === c.number)) {
                            prev.prints.push({ set: c.set, number: c.number });
                        }
                    } else {
                        out.set(k, {
                            name: c.name, set: c.set, number: c.number, count: c.count,
                            prints: c.set ? [{ set: c.set, number: c.number }] : []
                        });
                    }
                });
                return out;
            }
            const oldMap = fold(deckA);
            const newMap = fold(deckB);

            const allKeys = new Set([...oldMap.keys(), ...newMap.keys()]);
            const allDisplayCards = [];

            allKeys.forEach(key => {
                const oldCard = oldMap.get(key);
                const newCard = newMap.get(key);

                if (oldCard && !newCard) {
                    allDisplayCards.push({ name: oldCard.name, set: oldCard.set, number: oldCard.number, oldCount: oldCard.count, newCount: 0, changeType: 'removed' });
                } else if (!oldCard && newCard) {
                    allDisplayCards.push({ name: newCard.name, set: newCard.set, number: newCard.number, oldCount: 0, newCount: newCard.count, changeType: 'new' });
                } else if (oldCard.count !== newCard.count) {
                    allDisplayCards.push({ name: newCard.name, set: newCard.set, number: newCard.number, oldCount: oldCard.count, newCount: newCard.count, changeType: 'changed' });
                } else {
                    // Same card, same count. If the PRINT moved, say so — it is
                    // a real difference between the two lists, just not a
                    // deckbuilding one, and calling it "added + removed" was
                    // the bug.
                    const pa = (oldCard.prints || []).map(p => `${p.set} ${p.number}`).sort().join(', ');
                    const pb = (newCard.prints || []).map(p => `${p.set} ${p.number}`).sort().join(', ');
                    allDisplayCards.push({
                        name: newCard.name, set: newCard.set, number: newCard.number,
                        oldCount: oldCard.count, newCount: newCard.count,
                        changeType: 'unchanged',
                        printChanged: !!(pa && pb && pa !== pb),
                        printFrom: pa, printTo: pb
                    });
                }
            });

            // Render into the profile result div using the same display function
            const origTarget = document.getElementById('deckCompareResult');
            resultDiv.classList.remove('d-none');
            // Temporarily swap the target to render into profile
            const fakeName = 'Deck A';
            window.lastDeckComparisonCards = allDisplayCards;

            // Inline render (reuse display logic)
            const removed = allDisplayCards.filter(c => c.changeType === 'removed');
            const added = allDisplayCards.filter(c => c.changeType === 'new');
            const changed = allDisplayCards.filter(c => c.changeType === 'changed');
            const unchanged = allDisplayCards.filter(c => c.changeType === 'unchanged');

            let html = `
                <div id="deckCompareContent">
                <div style="background: linear-gradient(135deg, var(--solid-info) 0%, #764ba2 100%); padding: 12px 16px; border-radius: 10px; margin-bottom: 12px; color: white;">
                    <div style="display:flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
                        <h3 style="margin: 0; font-size: 1.1em;">Deck A vs Deck B</h3>
                        <button onclick="openCompareScreenshotModal()" style="border: none; border-radius: 6px; padding: 6px 10px; background: rgba(255,255,255,0.25); color: white; font-weight: 600; cursor: pointer; font-size: 0.85em;" title="${escapeHtml(t('compare.shareTitle'))}">${t('compare.share')}</button>
                    </div>
                    <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-top: 10px;">
                        <div style="background: rgba(255,255,255,0.2); padding: 6px; border-radius: 6px; text-align: center;">
                            <div style="font-size: 1.5em; font-weight: bold;">${removed.length}</div>
                            <div style="font-size: 0.75em; opacity: 0.9;">${t('compare.removed')}</div>
                        </div>
                        <div style="background: rgba(255,255,255,0.2); padding: 6px; border-radius: 6px; text-align: center;">
                            <div style="font-size: 1.5em; font-weight: bold;">${added.length}</div>
                            <div style="font-size: 0.75em; opacity: 0.9;">${t('compare.added')}</div>
                        </div>
                        <div style="background: rgba(255,255,255,0.2); padding: 6px; border-radius: 6px; text-align: center;">
                            <div style="font-size: 1.5em; font-weight: bold;">${changed.length}</div>
                            <div style="font-size: 0.75em; opacity: 0.9;">${t('compare.changed')}</div>
                        </div>
                        <div style="background: rgba(255,255,255,0.2); padding: 6px; border-radius: 6px; text-align: center;">
                            <div style="font-size: 1.5em; font-weight: bold;">${unchanged.length}</div>
                            <div style="font-size: 0.75em; opacity: 0.9;">${t('compare.unchanged')}</div>
                        </div>
                    </div>
                </div>
            `;

            const groups = [
                { type: 'removed', title: t('compare.removed'), color: '#e74c3c', cards: removed },
                { type: 'new', title: t('compare.added'), color: '#27ae60', cards: added },
                { type: 'changed', title: t('compare.changed'), color: '#f39c12', cards: changed },
                { type: 'unchanged', title: t('compare.unchanged'), color: '#95a5a6', cards: unchanged }
            ];

            groups.forEach(group => {
                if (group.cards.length > 0) {
                    html += `
                        <div style="margin-bottom: 10px;">
                            <h4 style="background: ${group.color}; color: white; padding: 6px 12px; border-radius: 6px; margin: 0 0 6px 0; font-size: 0.95em;">${group.title} (${group.cards.length})</h4>
                            <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 6px;">
                    `;
                    group.cards.forEach(card => {
                        const countDisplay = group.type === 'removed' ? `${card.oldCount} → 0` :
                                           group.type === 'new' ? `0 → ${card.newCount}` :
                                           group.type === 'changed' ? `${card.oldCount} → ${card.newCount}` :
                                           `${card.newCount}x`;
                        const cardData = cardsBySetNumberMap[`${card.set}-${card.number}`];
                        const imageUrl = cardData ? cardData.image_url : '';
                        const proxyQty = group.type === 'new' ? card.newCount : card.newCount - card.oldCount;
                        const showProxy = (group.type === 'new' || (group.type === 'changed' && card.newCount > card.oldCount)) && proxyQty > 0;
                        const escapedName = (card.name || '').replace(/'/g, "\\'");
                        const escapedSet = (card.set || '').replace(/'/g, "\\'");
                        const escapedNum = (card.number || '').replace(/'/g, "\\'");
                        const proxyBtn = showProxy ? `<button onclick="addCardToProxy('${escapedName}','${escapedSet}','${escapedNum}',${proxyQty})" style="margin-top:4px;border:none;border-radius:4px;padding:3px 8px;background:var(--solid-bad);color:white;font-weight:600;cursor:pointer;font-size:0.7em;width:100%;">+${proxyQty} Proxy</button>` : '';
                        html += `
                            <div style="background: white; border: 2px solid ${group.color}; border-radius: 6px; padding: 6px; text-align: center;">
                                ${imageUrl ? `<img src="${imageUrl}" alt="${card.name}" loading="lazy" decoding="async" style="width: 100%; border-radius: 4px; margin-bottom: 4px; aspect-ratio: 2.5/3.5; object-fit: cover;">` : `<div style="width:100%;aspect-ratio:2.5/3.5;background:#ddd;border-radius:4px;display:flex;align-items:center;justify-content:center;font-size:0.7em;color:#999;">${card.set} ${card.number}</div>`}
                                <div style="font-weight: 600; font-size: 0.75em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${card.name}">${card.name}</div>
                                <div style="font-size: 0.95em; font-weight: bold; color: ${group.color};">${countDisplay}</div>
                                ${card.printChanged ? `<div style="font-size:0.62em;color:#8a6d3b;background:#fcf8e3;border-radius:3px;padding:1px 3px;margin-top:2px;" title="${card.printFrom} → ${card.printTo}">anderer Print</div>` : ''}
                                ${proxyBtn}
                            </div>
                        `;
                    });
                    html += `</div></div>`;
                }
            });

            const unparsedLines = [].concat(deckA.unparsed || [], deckB.unparsed || []);
            if (unparsedLines.length) {
                // Dropping a line silently means a card is missing from the
                // comparison and the user cannot tell. Say it out loud.
                html += `
                    <details style="margin-top:10px;font-size:12px;">
                        <summary style="cursor:pointer;color:#856404;font-weight:600;">
                            ${unparsedLines.length} Zeile(n) nicht gelesen — anzeigen
                        </summary>
                        <ul style="margin:6px 0 0;padding-left:18px;color:#666;">
                            ${unparsedLines.map(l => `<li>${escapeHtml(l)}</li>`).join('')}
                        </ul>
                    </details>`;
            }

            html += `</div>`;
            resultDiv.innerHTML = html;
        }
        window.profileCompareDecklists = profileCompareDecklists;
        
        // Add ESC key handler for Deck Compare
        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape' && !e.defaultPrevented) {
                const modal = document.getElementById('deckCompareModal');
                if (modal && modal.style.display === 'flex') {
                    closeDeckCompare();
                }
            }
        });

        // Same card, regardless of which print was written down. Strips the
        // set/number noise, unifies the punctuation people actually type
        // (apostrophes from phones, "Professor's" vs "Professors"), and lower
        // -cases. Without this the comparison keyed on SET-NUMBER, so a reprint
        // counted as a different card entirely.
        function normalizeDeckCardName(name) {
            return String(name || '')
                .replace(/[\u2018\u2019\u02BC]/g, "'")
                .replace(/\s+/g, ' ')
                .trim()
                .toLowerCase()
                .replace(/[.'']/g, '')
                .replace(/\s*\(.*?\)\s*/g, ' ')
                .trim();
        }
        window.normalizeDeckCardName = normalizeDeckCardName;

        function parseDeckList(text) {
            const deck = [];
            deck.unparsed = [];
            const lines = text.split('\n');
            
            for (let line of lines) {
                line = line.trim();
                if (!line) continue;
                if (line.includes('Pokémon:') || line.includes('Trainer:') || line.includes('Energy:')) continue;
                
                // Format: "2 Lunatone ASC 105" or "2 Lunatone ASC 105 PH" or "1 Meowth ex M3 61"
                // Extract: count, card name, set code (including Japanese sets like M3, M2a
                // and sets starting with a digit like 30C, VP-38), set number
                const match = line.match(/^(\d+)\s+(.+?)\s+([A-Z0-9]*[A-Z][A-Z0-9]*[a-z]*)\s+(\d+)[a-z]?(?=\s|$)/);
                if (match) {
                    const count = parseInt(match[1]);
                    const cardName = match[2].trim();
                    const setCode = match[3];
                    const setNumber = match[4];
                    
                    deck.push({
                        count: count,
                        name: cardName,
                        set: setCode,
                        number: setNumber,
                        key: `${setCode}-${setNumber}`,   // exact print
                        nameKey: normalizeDeckCardName(cardName)  // the card itself
                    });
                } else {
                    // Fallback: PTCGL basic energy lines like "10 Basic {R} Energy Energy"
                    const energyMatch = line.match(/^(\d+)\s+Basic\s+\{([RGWLPFDM])\}\s+Energy/i);
                    if (energyMatch) {
                        const energyMap = { G:'1', R:'2', W:'3', L:'4', P:'5', F:'6', D:'7', M:'8' };
                        const energyNames = { G:'Basic Grass Energy', R:'Basic Fire Energy', W:'Basic Water Energy', L:'Basic Lightning Energy', P:'Basic Psychic Energy', F:'Basic Fighting Energy', D:'Basic Darkness Energy', M:'Basic Metal Energy' };
                        const code = energyMatch[2].toUpperCase();
                        const eName = energyNames[code] || 'Basic Energy';
                        deck.push({
                            count: parseInt(energyMatch[1]),
                            name: eName,
                            set: 'SVE',
                            number: energyMap[code] || '1',
                            key: `SVE-${energyMap[code] || '1'}`,
                            nameKey: normalizeDeckCardName(eName)
                        });
                    } else {
                        // "4 Iono" — no set/number. Extremely common in hand-typed
                        // and older exports, and it used to be dropped without a
                        // word, so the card silently vanished from the comparison.
                        const loose = line.match(/^(\d+)\s+(.+?)\s*$/);
                        if (loose) {
                            const looseName = loose[2].trim();
                            deck.push({
                                count: parseInt(loose[1]),
                                name: looseName,
                                set: '',
                                number: '',
                                key: `NAME-${normalizeDeckCardName(looseName)}`,
                                nameKey: normalizeDeckCardName(looseName),
                                noPrint: true
                            });
                        } else if (deck.unparsed) {
                            deck.unparsed.push(line);
                        }
                    }
                }
            }
            
            return deck;
        }
        
        // Check if two cards are the same international print
        function areSameInternationalPrint(set1, number1, set2, number2) {
            if (set1 === set2 && number1 === number2) return true;
            
            // Check if cards database is loaded (FE-123: ohne Object.keys über alle Karten)
            if (!(typeof kartenIndexGeladen === 'function' ? kartenIndexGeladen() : (cardsBySetNumberMap && Object.keys(cardsBySetNumberMap).length))) {
                console.warn('[areSameInternationalPrint] cardsBySetNumberMap not loaded yet!');
                return false;
            }
            
            // SPECIAL CASE: Basic Energies are always the same card regardless of set
            const card1 = cardsBySetNumberMap[`${set1}-${number1}`];
            const card2 = cardsBySetNumberMap[`${set2}-${number2}`];
            if (card1 && card2 && isBasicEnergy(card1.name) && isBasicEnergy(card2.name)) {
                if (card1.name === card2.name) {
                    devLog(`[areSameInternationalPrint] ? Basic Energy match: ${set1} ${number1} ? ${set2} ${number2} (${card1.name})`);
                    return true;
                }
            }
            
            // Get all international prints for card 1
            const prints1 = getInternationalPrintsForCard(set1, number1);
            
            // Check if card 2 is in the international prints of card 1
            if (prints1 && prints1.length > 0) {
                const match = prints1.some(p => p.set === set2 && p.number === number2);
                if (match) {
                    devLog(`[areSameInternationalPrint] ? Match found: ${set1} ${number1} ? ${set2} ${number2}`);
                    return true;
                }
            }
            
            // Also check in reverse direction (card 2 -> card 1)
            const prints2 = getInternationalPrintsForCard(set2, number2);
            if (prints2 && prints2.length > 0) {
                const match = prints2.some(p => p.set === set1 && p.number === number1);
                if (match) {
                    devLog(`[areSameInternationalPrint] ? Match found (reverse): ${set1} ${number1} ? ${set2} ${number2}`);
                    return true;
                }
            }
            
            devLog(`[areSameInternationalPrint] ? No match: ${set1} ${number1} vs ${set2} ${number2}`);
            return false;
        }

        function compareDeckLists() {
            const oldDeckText = document.getElementById('oldDeckListInput').value.trim();
            
            if (!oldDeckText) {
                showToast(t('toast.pasteOldList'), 'warning');
                return;
            }
            
            if (!currentDeckSource) {
                showToast(t('toast.noDeckSource'), 'error');
                return;
            }
            
            // Check if card database is loaded
            if (!cardsBySetNumberMap || Object.keys(cardsBySetNumberMap).length === 0) {
                console.error('[deckCompare] ERROR: cardsBySetNumberMap not loaded!');
                showToast(t('toast.cardsNotLoadedWait'), 'warning');
                return;
            }
            
            devLog(`[deckCompare] cardsBySetNumberMap loaded: ${Object.keys(cardsBySetNumberMap).length} cards`);
            
            // Parse old deck (from text input)
            const oldDeck = parseDeckList(oldDeckText);
            devLog('[deckCompare] Old deck parsed:', oldDeck);
            
            // Get current deck and convert to same format
            const deckMap = currentDeckSource === 'cityLeague' ? window.cityLeagueDeck :
                           currentDeckSource === 'currentMeta' ? window.currentMetaDeck :
                           window.pastMetaDeck;
            
            if (!deckMap || Object.keys(deckMap).length === 0) {
                showToast(t('toast.deckEmpty'), 'warning');
                return;
            }
            
            const currentDeck = [];
            for (const [key, count] of Object.entries(deckMap)) {
                // Key format: "CardName (SET NUMBER)" or just "CardName"
                const match = key.match(/^(.+?)\s+\(([A-Z0-9]+)\s+(\d+)\)$/);
                if (match) {
                    const cardName = match[1];
                    const setCode = match[2];
                    const setNumber = match[3];
                    currentDeck.push({
                        count: count,
                        name: cardName,
                        set: setCode,
                        number: setNumber,
                        key: `${setCode}-${setNumber}`
                    });
                } else {
                    // No set info available, just use card name
                    currentDeck.push({
                        count: count,
                        name: key,
                        set: null,
                        number: null,
                        key: key
                    });
                }
            }
            devLog('[deckCompare] Current deck parsed:', currentDeck);
            
            // Use common comparison logic
            performDeckComparison(oldDeck, currentDeck, 'Manual Decklist');
        }

        // ================================================================
        // PHASE 3: DECK SHARING VIA URL
        // ================================================================

        /**
         * Share deck via URL
         * Uses Firebase Firestore for short links if available, otherwise Base64
         */
        const geteilteDecks = new Map();   // Deckinhalt -> Kennung des Links
        async function shareDeck(source) {
            let deck, order, archetype;
            if (source === 'cityLeague') {
                deck = window.cityLeagueDeck; order = window.cityLeagueDeckOrder; archetype = window.currentCityLeagueArchetype;
            } else if (source === 'currentMeta') {
                deck = window.currentMetaDeck; order = window.currentMetaDeckOrder; archetype = window.currentMetaArchetype;
            } else if (source === 'pastMeta') {
                deck = window.pastMetaDeck; order = window.pastMetaDeckOrder; archetype = window.pastMetaCurrentArchetype;
            } else return;
            if (!deck || typeof deck !== 'object') { showDeckShareToast(t('deck.shareEmpty')); return; }
            const total = Object.values(deck || {}).reduce((s, c) => s + c, 0);
            if (total === 0) { showDeckShareToast(t('deck.shareEmpty')); return; }
            
            const payload = { deck, order, archetype, source, timestamp: Date.now() };

            // Try Firebase Firestore for short links (if available)
            if (window.db && typeof window.db.collection === 'function') {
                try {
                    // VP-37 (22.12.2026): jeder Klick legte ein neues oeffentliches
                    // Dokument an, das niemand mehr loeschen kann. Dasselbe Deck
                    // bekommt in dieser Sitzung denselben Link.
                    const inhalt = JSON.stringify([deck, order, archetype, source]);
                    let shareId = geteilteDecks.get(inhalt);
                    if (!shareId) {
                        shareId = generateShortId();
                        await geteiltenLinkAnlegen(shareId, payload, total);
                        geteilteDecks.set(inhalt, shareId);
                    }
                    
                    const url = new URL(window.location.href);
                    url.searchParams.set('sharedDeck', shareId);
                    
                    navigator.clipboard.writeText(url.toString()).then(() => {
                        showDeckShareToast(t('deck.shareCopied', { n: total }));
                    }).catch(() => { showInputModal({ title: t('deck.shareTitle'), message: t('deck.shareMessage'), defaultValue: url.toString(), readonly: true }); });
                    return;
                } catch (err) {
                    console.warn('[shareDeck] Firebase Firestore failed, falling back to Base64:', err);
                }
            }

            // Fallback: Base64 encoding (always works, no DB needed)
            const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
            const url = new URL(window.location.href);
            url.searchParams.set('deck', encoded);
            navigator.clipboard.writeText(url.toString()).then(() => {
                showDeckShareToast(t('deck.shareCopiedLong', { n: total }));
            }).catch(() => { showInputModal({ title: t('deck.shareTitle'), message: t('deck.shareMessage'), defaultValue: url.toString(), readonly: true }); });
        }

        /**
         * VP-37 (Hausi 22.12.2026): wer angemeldet teilt, darf den Link wieder
         * loeschen. Besitzer (nicht lesbar) und die eigene Liste entstehen im
         * selben Batch wie der Link. Lehnt die Datenbank das ab, weil dort noch
         * die alten Regeln gelten, wird geteilt wie bisher — ohne Loeschrecht.
         */
        async function geteiltenLinkAnlegen(shareId, payload, total) {
            const link = window.db.collection('shared_decks').doc(shareId);
            const user = window.auth && window.auth.currentUser;
            if (user && typeof window.db.batch === 'function') {
                try {
                    const b = window.db.batch();
                    b.set(link, payload);
                    b.set(link.collection('besitz').doc('konto'), { uid: user.uid });
                    b.set(window.db.collection('users').doc(user.uid).collection('geteilteDecks').doc(shareId),
                        { archetype: payload.archetype || '', karten: total, timestamp: payload.timestamp });
                    await b.commit();
                    geteilteLinksZeigen();
                    return;
                } catch (err) {
                    if (!err || err.code !== 'permission-denied') throw err;
                }
            }
            await link.set(payload);
        }

        /** Meine Decks: die eigenen geteilten Links, je mit „Löschen". Ohne Links bleibt die Stelle leer. */
        async function geteilteLinksZeigen() {
            const ort = document.getElementById('geteilte-links');
            const user = window.auth && window.auth.currentUser;
            if (!ort) return;
            if (!user || !window.db) { ort.innerHTML = ''; return; }
            let links = [];
            try {
                const snap = await window.db.collection('users').doc(user.uid).collection('geteilteDecks').get();
                links = snap.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
            } catch (err) { console.warn('[geteilteLinks]', err && err.message); return; }
            const offen = !!(ort.querySelector('details') || {}).open;
            ort.innerHTML = !links.length ? '' : `<details class="geteilte-links"${offen ? ' open' : ''}><summary>${escapeHtml(t('deck.linksTitel', { n: links.length }))}</summary>
                <p>${escapeHtml(t('deck.linksText'))}</p><ul>${links.map(l => `<li><span>${escapeHtml(l.archetype || t('deck.linksOhneName'))} <small>${escapeHtml(t('deck.linksZeile', {
                    n: l.karten || 0, datum: new Date(l.timestamp || 0).toLocaleDateString(getLang() === 'de' ? 'de-DE' : 'en-GB') }))}</small></span>
                <button type="button" class="btn btn-outline" data-geteilt="${escapeHtml(l.id)}">${escapeHtml(t('deck.linksLoeschen'))}</button></li>`).join('')}</ul></details>`;
            ort.querySelectorAll('[data-geteilt]').forEach(k => k.addEventListener('click', () => geteiltenLinkLoeschen(k.getAttribute('data-geteilt'))));
        }

        async function geteiltenLinkLoeschen(shareId) {
            const user = window.auth && window.auth.currentUser;
            if (!user || !window.db || !shareId) return;
            if (!(await window.zeigeBestaetigung({ text: t('deck.linksFrage'), ok: t('deck.linksLoeschen'), gefaehrlich: true }))) return;
            const link = window.db.collection('shared_decks').doc(shareId);
            try {
                const b = window.db.batch();
                b.delete(link);
                // besitz/konto bleibt stehen: so kann niemand unter der alten Adresse etwas Neues anlegen.
                b.delete(window.db.collection('users').doc(user.uid).collection('geteilteDecks').doc(shareId));
                await b.commit();
                geteilteDecks.forEach((id, inhalt) => { if (id === shareId) geteilteDecks.delete(inhalt); });
                showDeckShareToast(t('deck.linksWeg'));
            } catch (err) {
                console.warn('[geteilteLinks] nicht geloescht:', err && err.message);
                showToast(t('deck.linksFehler'), 'error');
            }
            geteilteLinksZeigen();
        }
        window.geteilteLinksZeigen = geteilteLinksZeigen;

        function generateShortId() {
            const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
            let id = '';
            for (let i = 0; i < 6; i++) {
                id += chars.charAt(Math.floor(Math.random() * chars.length));
            }
            return id;
        }

        function showDeckShareToast(msg) {
            let toast = document.getElementById('deckShareToast');
            if (!toast) {
                toast = document.createElement('div');
                toast.id = 'deckShareToast';
                toast.style.cssText = 'position:fixed;bottom:30px;left:50%;transform:translateX(-50%);background:var(--solid-ok);color:white;padding:14px 28px;border-radius:30px;font-weight:bold;font-size:1em;z-index:99999;box-shadow:0 4px 20px rgba(0,0,0,0.25);opacity:0;transition:opacity 0.3s;pointer-events:none;width:max-content;max-width:calc(100vw - 32px);box-sizing:border-box;text-align:center;';
                document.body.appendChild(toast);
            }
            toast.textContent = msg;
            toast.style.opacity = '1';
            clearTimeout(toast._timeout);
            toast._timeout = setTimeout(() => { toast.style.opacity = '0'; }, 5000);
        }

        async function importDeckFromUrl() {
            try {
                const params = new URLSearchParams(window.location.search);
                
                // Priority 1: Firebase Firestore short link (?sharedDeck=ID)
                const sharedId = params.get('sharedDeck');
                if (sharedId && window.db && typeof window.db.collection === 'function') {
                    try {
                        const docRef = await window.db.collection('shared_decks').doc(sharedId).get();
                        if (docRef.exists) {
                            const payload = docRef.data();
                            await loadDeckFromPayload(payload);
                            // Remove sharedDeck param from URL
                            const cleanUrl = new URL(window.location.href);
                            cleanUrl.searchParams.delete('sharedDeck');
                            window.history.replaceState({}, '', cleanUrl.toString());
                            return;
                        } else {
                            console.warn('[importDeckFromUrl] Shared deck not found:', sharedId);
                            showDeckShareToast(t('deck.shareNotFound'));
                            return;
                        }
                    } catch (err) {
                        console.warn('[importDeckFromUrl] Firestore fetch failed:', err);
                    }
                }

                // Priority 2: Base64 encoded deck (?deck=...)
                const encoded = params.get('deck');
                if (!encoded) return;
                const payload = JSON.parse(decodeURIComponent(escape(atob(encoded))));
                await loadDeckFromPayload(payload);
                // Remove deck param from URL
                const cleanUrl = new URL(window.location.href);
                cleanUrl.searchParams.delete('deck');
                window.history.replaceState({}, '', cleanUrl.toString());
            } catch (e) {
                console.warn('[importDeckFromUrl] Failed:', e);
            }
        }

        async function loadDeckFromPayload(payload) {
            const { deck, order, archetype, source } = payload;
            if (!deck || !source) return;
            
            if (source === 'cityLeague') {
                window.cityLeagueDeck = deck;
                window.cityLeagueDeckOrder = order || Object.keys(deck);
                window.currentCityLeagueArchetype = archetype || null;
            } else if (source === 'currentMeta') {
                window.currentMetaDeck = deck;
                window.currentMetaDeckOrder = order || Object.keys(deck);
                window.currentMetaArchetype = archetype || null;
            } else if (source === 'pastMeta') {
                window.pastMetaDeck = deck;
                window.pastMetaDeckOrder = order || Object.keys(deck);
                window.pastMetaCurrentArchetype = archetype || null;
            } else return;
            
            // Navigate to the deck builder tab for this source
            const tabMap = { cityLeague: 'city-league-analysis', currentMeta: 'current-analysis', pastMeta: 'past-meta' };
            const targetTab = tabMap[source];
            if (targetTab && typeof switchTab === 'function') switchTab(targetTab);
            
            // Defer display until card database is populated
            window._pendingUrlImport = source;
            const poll = setInterval(() => {
                if (window.allCardsDatabase && window.allCardsDatabase.length > 0) {
                    clearInterval(poll);
                    updateDeckDisplay(window._pendingUrlImport);
                    window._pendingUrlImport = null;
                }
            }, 200);
            setTimeout(() => clearInterval(poll), 30000);
            
            const total = Object.values(deck).reduce((s, c) => s + c, 0);
            showDeckShareToast(`Deck imported: ${total} cards`);
        }

        // ================================================================
        // PTCGL IMPORT/EXPORT (Pokémon Trading Card Game Live Format)
        // ================================================================

        /**
         * Export deck to PTCGL format (official Pokémon TCG Live text format)
         * Format: "Count CardName SetCode SetNumber" per line
         * Grouped by: Pokémon, Trainer, Energy (separated by blank lines)
         */
        function exportToPTCGL(source) {
            let deck, archetype;
            if (source === 'cityLeague') {
                deck = window.cityLeagueDeck;
                archetype = window.currentCityLeagueArchetype || 'My Deck';
            } else if (source === 'currentMeta') {
                deck = window.currentMetaDeck;
                archetype = window.currentMetaArchetype || 'My Deck';
            } else if (source === 'pastMeta') {
                deck = window.pastMetaDeck;
                archetype = window.pastMetaCurrentArchetype || 'My Deck';
            } else return;

            const total = Object.values(deck || {}).reduce((s, c) => s + c, 0);
            if (total === 0) {
                showDeckShareToast((typeof getLang === 'function' && getLang() === 'en') ? 'No cards in deck to export!' : 'Keine Karten im Deck zum Exportieren.');
                return;
            }

            // Build card database map
            const allCardsDb = window.allCardsDatabase || [];
            const cardsByName = {};
            allCardsDb.forEach(card => {
                if (!cardsByName[card.name]) cardsByName[card.name] = [];
                cardsByName[card.name].push(card);
            });

            // Group cards by supertype (Pokemon, Trainer, Energy)
            const pokemon = [];
            const trainers = [];
            const energy = [];

            for (const [deckKey, count] of Object.entries(deck)) {
                if (count <= 0) continue;

                // Extract card name and set info
                let cardName = deckKey.replace(/\s*\([^)]+\)$/, '').trim();
                let setCode = '';
                let setNumber = '';

                const setMatch = deckKey.match(/\(([A-Z0-9-]+)\s+([A-Z0-9]+)\)$/);
                if (setMatch) {
                    setCode = setMatch[1];
                    setNumber = setMatch[2];
                }

                // Fallback: look up from database if no set info in deckKey
                if (!setCode && cardsByName[cardName] && cardsByName[cardName].length > 0) {
                    const card = cardsByName[cardName][0];
                    setCode = card.set;
                    setNumber = card.number;
                }

                // Determine supertype
                let supertype = 'Pokemon'; // default
                if (cardsByName[cardName] && cardsByName[cardName].length > 0) {
                    const card = cardsByName[cardName][0];
                    const type = (card.type || '').toLowerCase();
                    if (type.includes('energy')) {
                        supertype = 'Energy';
                    } else if (type.includes('trainer') || type.includes('item') || 
                               type.includes('supporter') || type.includes('stadium') || 
                               type.includes('tool')) {
                        supertype = 'Trainer';
                    }
                }

                const line = `${count} ${cardName} ${setCode} ${setNumber}`.trim();

                if (supertype === 'Pokemon') pokemon.push(line);
                else if (supertype === 'Trainer') trainers.push(line);
                else if (supertype === 'Energy') energy.push(line);
            }

            /* DIE ABSCHNITTSZAHLEN WAREN ZEILEN, NICHT KARTEN
               (05.09.2026). `pokemon.length` ist die Zahl der ZEILEN,
               das PTCGL-Format erwartet die Zahl der KARTEN im
               Abschnitt. Gemessen an einem gebauten Dragapult-Blaziken-
               Deck mit 60 Karten:

                 Pokémon: 12      tatsaechlich 22 Pokemon-Karten
                 Trainer: 14      tatsaechlich 30 Trainer-Karten
                 Energy: 3        tatsaechlich  8 Energie-Karten
                 Total Cards: 60

               12+14+3 = 29 und widerspricht der Zeile direkt darunter.
               Der eigene Importer ignoriert die Kopfzeilen (Rundreise
               geprueft: 60 -> 60, null Unterschiede) — jeder fremde
               Importer liest sie. */
            const _summe = (zeilen) => zeilen.reduce((a, z) => {
                const n = parseInt(String(z).trim(), 10);
                return a + (Number.isFinite(n) ? n : 0);
            }, 0);

            // Build PTCGL format
            let ptcglText = `Pokémon: ${_summe(pokemon)}\n`;
            ptcglText += pokemon.join('\n');
            ptcglText += '\n\nTrainer: ' + _summe(trainers) + '\n';
            ptcglText += trainers.join('\n');
            ptcglText += '\n\nEnergy: ' + _summe(energy) + '\n';
            ptcglText += energy.join('\n');
            ptcglText += '\n\nTotal Cards: ' + total;

            // Copy to clipboard
            navigator.clipboard.writeText(ptcglText).then(() => {
                showDeckShareToast((typeof getLang === 'function' && getLang() === 'en') ? `PTCGL export copied! (${total} cards)` : `PTCGL-Liste kopiert (${total} Karten).`);
            }).catch(() => {
                // Fallback: show in modal
                showInputModal({ title: 'PTCGL Export', message: (typeof getLang === 'function' && getLang() === 'en') ? 'Copy this PTCGL deck list:' : 'Diese Liste in PTCGL einfügen:', defaultValue: ptcglText, readonly: true, textarea: true });
            });
        }

        /**
         * Import deck from PTCGL format
         * Expects text format: "Count CardName SetCode SetNumber"
         * Parses and populates the deck builder
         */
        async function importFromPTCGL(source) {
            // UI-7 (26.09.2026): der Import ERSETZT das Deck. Das stand bis
            // hierher nur im title-Attribut des Knopfes — auf dem Telefon gibt
            // es keinen Tooltip. Jetzt sagt es der Dialog selbst, mit der Zahl
            // der Karten, die verloren gingen.
            const bisher = (source === 'cityLeague' ? window.cityLeagueDeck
                : source === 'currentMeta' ? window.currentMetaDeck
                : source === 'pastMeta' ? window.pastMetaDeck : null) || {};
            const bisherKarten = Object.values(bisher).reduce((s, c) => s + (Number(c) || 0), 0);
            const hinweis = bisherKarten > 0 ? '\n\n' + t('deck.importPTCGLReplaces', { n: bisherKarten }) : '';
            const ptcglText = await showInputModal({ title: t('deck.importPTCGLModalTitle'), message: t('deck.importPTCGLModalMsg') + hinweis, textarea: true, placeholder: '4 Charizard ex PAL 234\n3 Rare Candy SVI 191\n...' });
            if (!ptcglText) return;

            const allCardsDb = window.allCardsDatabase || [];
            const cardsBySetNumber = {};
            allCardsDb.forEach(card => {
                const key = `${card.set}_${card.number}`;
                cardsBySetNumber[key] = card;
            });
            /* FE-80 (08.12.2026): Nachdrucke, die die Datenbank nur als
               international_prints fuehrt (z. B. Grass Energy MEE 9 —
               genau so steht sie in den Major-Listen und in „Liste kopieren"). */
            const nachdrucke = ptcglNachdruckIndex(allCardsDb);

            // FE-41 (03.10.2026, Tiefenanalyse F-03): unbekannte Karten wurden
            // still uebernommen (unsichtbar im Raster, aber mitgezaehlt und
            // mit exportiert), nicht erkannte Zeilen nur gezaehlt. Jetzt kommt
            // nur ins Deck, was es (Set, Nummer) in der Datenbank gibt; beide
            // Listen werden woertlich gezeigt.
            const gelesen = ptcglZeilenLesen(ptcglText, cardsBySetNumber, nachdrucke);
            const newDeck = gelesen.deck;
            const importCount = gelesen.zeilen;
            const errorCount = gelesen.nichtErkannt.length + gelesen.nichtGefunden.length;
            const hinweise = [];
            if (gelesen.summe !== 60) hinweise.push(t('deck.importNicht60', { n: gelesen.summe }));
            if (gelesen.ueberVier.length) hinweise.push(t('deck.importUeberVier'));

            if (importCount === 0) {
                showDeckShareToast(t('deck.importPTCGLNone'));
                return;
            }

            // Set the deck
            if (source === 'cityLeague') {
                window.cityLeagueDeck = newDeck;
                window.cityLeagueDeckOrder = Object.keys(newDeck);
            } else if (source === 'currentMeta') {
                window.currentMetaDeck = newDeck;
                window.currentMetaDeckOrder = Object.keys(newDeck);
            } else if (source === 'pastMeta') {
                window.pastMetaDeck = newDeck;
                window.pastMetaDeckOrder = Object.keys(newDeck);
            }

            updateDeckDisplay(source);
            const totalCards = Object.values(newDeck).reduce((s, c) => s + c, 0);
            showDeckShareToast(t('deck.importPTCGLDone', { n: importCount, total: totalCards })
                + (errorCount > 0 ? ' | ' + t('deck.importPTCGLErrors', { n: errorCount }) : '')
                + (hinweise.length ? ' | ' + hinweise.join(' | ') : ''));
            if (errorCount > 0 || gelesen.ueberVier.length || gelesen.umbenannt.length) {
                const bericht = []
                    .concat(gelesen.ueberVier.length ? [t('deck.importUeberVier')].concat(gelesen.ueberVier, ['']) : [])
                    .concat(gelesen.umbenannt.length ? [t('deck.importUmbenannt')].concat(gelesen.umbenannt, ['']) : [])
                    .concat(gelesen.nichtGefunden.length ? [t('deck.importNichtGefunden')].concat(gelesen.nichtGefunden) : [])
                    .concat(gelesen.nichtGefunden.length && gelesen.nichtErkannt.length ? [''] : [])
                    .concat(gelesen.nichtErkannt.length ? [t('deck.importNichtErkannt')].concat(gelesen.nichtErkannt) : [])
                    .join('\n');
                showInputModal({ title: t('deck.importBerichtTitel'), message: t('deck.importBerichtText'),
                    defaultValue: bericht, readonly: true, textarea: true });
            }
        }

        /** FE-41: Liest eine PTCGL-Liste. Nur Zeilen mit (Set, Nummer), die es
         *  in der Datenbank gibt, kommen ins Deck; nie ueber den Namen. */
        /* FE-80 (08.12.2026, Hausi: „das Einfügen der Energien funktioniert
           immer noch nicht" — „16 Grass Energy MEE 9" kam als „Set und Nummer
           nicht in der Kartendatenbank" zurück). MEE 9 hat keine eigene Zeile,
           steht aber in international_prints derselben Karte (MEE 1, SVE 9 …).
           Die Zuordnung laeuft ueber diese Druckliste — (Set, Nummer), nie
           ueber den Namen. Nur eindeutig: alle Treffer muessen dieselbe Karte
           (name_en) sein; bevorzugt wird ein Druck aus demselben Set. */
        function ptcglNachdruckIndex(allCardsDb) {
            const index = {};
            (allCardsDb || []).forEach(card => {
                String(card.international_prints || '').split(',').forEach(code => {
                    const k = code.trim().toUpperCase();
                    if (!k) return;
                    (index[k] = index[k] || []).push(card);
                });
            });
            return index;
        }

        function ptcglNachdruckFinden(nachdrucke, setCode, setNumber) {
            const treffer = (nachdrucke && nachdrucke[`${setCode}-${setNumber}`.toUpperCase()]) || [];
            if (!treffer.length) return null;
            const namen = new Set(treffer.map(c => String(c.name_en || c.name || '').trim().toLowerCase()));
            if (namen.size !== 1) return null;
            return treffer.find(c => c.set === setCode) || treffer[0];
        }

        function ptcglZeilenLesen(text, cardsBySetNumber, nachdrucke) {
            const PTCGL_SVE_BASIS = { 'Grass Energy': '17', 'Fire Energy': '18', 'Water Energy': '19', 'Lightning Energy': '20',
                'Psychic Energy': '21', 'Fighting Energy': '22', 'Darkness Energy': '23', 'Metal Energy': '24' };
            const deck = {};
            const nichtErkannt = [];
            const nichtGefunden = [];
            const umbenannt = [];
            const basisEnergie = {};
            let zeilen = 0;
            for (const line of String(text || '').split('\n')) {
                const trimmed = line.trim();
                /* FE-50 (06.10.2026): auch „Pokémon (19)" ist eine Kopfzeile. */
                if (!trimmed || /^(Pokémon|Pokemon|Trainer|Energy|Energie|Total Cards)\b[^0-9]*:?\s*\(?\s*\d*\s*\)?\s*$/i.test(trimmed)) continue;
                const match = trimmed.match(/^(\d+)\s+(.+?)\s+([A-Za-z0-9-]{2,5})\s+([A-Za-z0-9]+)$/);
                if (!match) { nichtErkannt.push(trimmed); continue; }
                const [, countStr, cardName, setRoh, setNumber] = match;
                const setCode = setRoh.toUpperCase();
                let dbKarte = cardsBySetNumber[`${setCode}_${setNumber}`];
                let zielSet = setCode, zielNummer = setNumber;
                if (!dbKarte) {
                    const ersatz = nachdrucke ? ptcglNachdruckFinden(nachdrucke, setCode, setNumber) : null;
                    if (!ersatz) { nichtGefunden.push(trimmed); continue; }
                    dbKarte = ersatz;
                    zielSet = ersatz.set;
                    zielNummer = ersatz.number;
                }
                /* FE-81 (08.12.2026, Hausi): Basis-Energie immer als SVE 17–24
                   (Festlegung, wie getPreferredVersionForCard und FE-34). Nur
                   wenn die Datenbank diesen Druck unter demselben Namen fuehrt. */
                if (/basic energy/i.test(dbKarte.type || '')) {
                    const sveNr = PTCGL_SVE_BASIS[String(dbKarte.name || '').replace(/^Basic\s+/i, '').trim()];
                    const sve = sveNr ? cardsBySetNumber[`SVE_${sveNr}`] : null;
                    if (sve && String(sve.name || '').trim() === String(dbKarte.name || '').replace(/^Basic\s+/i, '').trim()) {
                        dbKarte = sve; zielSet = 'SVE'; zielNummer = sveNr;
                    }
                }
                /* FE-50 (06.10.2026): der Name kommt aus der Datenbank, nicht
                   aus der Zeile — „1 Pikachu ASC 160" ist Dragapult ex.
                   (set, number) bestimmt die Karte, nie der Name. */
                const name = (dbKarte.name || '').trim() || cardName;
                if (dbKarte.name && dbKarte.name.trim() !== cardName.trim()) umbenannt.push(`${cardName} → ${dbKarte.name} (${zielSet} ${zielNummer})`);
                const deckKey = `${name} (${zielSet} ${zielNummer})`;
                deck[deckKey] = (deck[deckKey] || 0) + parseInt(countStr, 10);
                if (/basic energy/i.test(dbKarte.type || '')) basisEnergie[deckKey] = true;
                zeilen++;
            }
            /* FE-50: Hinweise statt stiller Uebernahme — mehr als 4 Kopien
               (ausser Basis-Energie) und eine Summe ungleich 60. */
            const ueberVier = Object.keys(deck).filter(k => deck[k] > 4 && !basisEnergie[k]).map(k => `${deck[k]}× ${k}`);
            const summe = Object.values(deck).reduce((a, n) => a + n, 0);
            return { deck, zeilen, nichtErkannt, nichtGefunden, umbenannt, ueberVier, summe };
        }
        window.ptcglZeilenLesen = ptcglZeilenLesen;
        window.ptcglNachdruckIndex = ptcglNachdruckIndex;
        window.ptcglNachdruckFinden = ptcglNachdruckFinden;

        // ================================================================
        // PHASE 2: OPENING HAND PROBABILITY (HYPERGEOMETRIC DISTRIBUTION)
        // ================================================================

        function hypergeomComb(n, k) {
            if (k < 0 || k > n) return 0;
            if (k === 0 || k === n) return 1;
            k = Math.min(k, n - k);
            let c = 1;
            for (let i = 0; i < k; i++) c = c * (n - i) / (i + 1);
            return c;
        }

        // P(drawing at least 1 of K target cards in hand of n from deck of N)
        function hypergeomProbAtLeastOne(N, K, n) {
            if (K <= 0 || N <= 0 || n <= 0) return 0;
            if (K >= N) return 1;
            const prob0 = hypergeomComb(N - K, n) / hypergeomComb(N, n);
            return Math.max(0, Math.min(1, 1 - prob0));
        }

        // Alternative implementation: Returns probability in percentage (0-100)
        // Calculates P(drawing at least 1 of targetCount cards in handSize draws from deckSize)
        function probAtLeastOne(deckSize, handSize, targetCount) {
            if (targetCount <= 0 || deckSize <= 0 || handSize <= 0) return 0;
            if (targetCount > deckSize - handSize) return 100; // 100% Chance
            let probZero = 1;
            for (let i = 0; i < handSize; i++) {
                probZero *= (deckSize - targetCount - i) / (deckSize - i);
            }
            return (1 - probZero) * 100;
        }

        /* Ein Satz statt eines leeren Kastens (Befund A-F3.37 / A-F4.63 / C11).
         *
         * Die Handstatistik hat sich in zwei Faellen weggeblendet oder
         * eine Zahl behauptet, die sie nicht hatte. GEMESSEN am
         * 07.09.2026 (tests/unit/test-handstatistik.js, die echte
         * Funktion im Sandkasten):
         *
         *   leeres Deck                 style.display = 'none',
         *                               innerHTML 0 Zeichen — genau das
         *                               Bild "die Statistik ist leer".
         *   60 Karten, Kartendatenbank
         *   NICHT geladen               "Basis auf der Hand 0,0 %",
         *                               "Mulligan 100,0 %" — 643 Zeichen
         *                               erfundene Statistik. window.
         *                               allCardsDatabase wird erst von
         *                               loadAllCardsDatabase() gesetzt
         *                               (app-core.js:3004); ohne sie
         *                               findet die Schleife kein
         *                               einziges Basis-Pokemon und
         *                               rechnet mit basicCount = 0
         *                               weiter.
         *
         * Beides ist jetzt ein sichtbarer Grund. Wo die Kartenarten
         * fehlen, steht keine Prozentzahl — dieselbe Regel, die
         * js/draw-simulator.js in _simIstBasis() schon fuehrt:
         * "unbekannt" ist nicht "kein Basis-Pokemon".
         */
        function _handStatsHinweis(el, textDe, textEn) {
            const de = (typeof getLang === 'function' && getLang() === 'de');
            el.innerHTML = '<div class="hand-stats-hinweis" role="status" aria-live="polite"'
                + ' style="font-size:0.85em;color:#777;padding:2px 0;">&#127922; '
                + (de ? textDe : textEn) + '</div>';
            el.style.display = 'block';
        }

        function updateOpeningHandStats(source) {
            const elId = source === 'cityLeague' ? 'cityLeagueHandStats'
                : source === 'currentMeta' ? 'currentMetaHandStats' : 'pastMetaHandStats';
            const el = document.getElementById(elId);
            if (!el) return;
            const deck = source === 'cityLeague' ? window.cityLeagueDeck
                : source === 'currentMeta' ? window.currentMetaDeck : window.pastMetaDeck;
            /* BEFUND B7, Nebenbefund (vorbestehend): N war die SUMME aller
               Eintraege. Ein Deck {A:4, B:-4} ergab N === 0 und damit
               "noch keine Karten im Deck", obwohl vier Karten drin lagen.
               Gezaehlt werden jetzt nur die positiven Eintraege — genau
               die, die die Schleife unten auch verarbeitet. Negative
               Eintraege sind kaputte Daten; sie werden gezaehlt und
               benannt statt stillschweigend gegengerechnet. */
            const _eintraege = Object.entries(deck || {});
            const N = _eintraege.reduce((s, e) => s + (Number(e[1]) > 0 ? Number(e[1]) : 0), 0);
            const _kaputt = _eintraege.filter(e => Number(e[1]) < 0).length;
            if (N === 0) {
                // Frueher: el.style.display = 'none'. Ein leerer Kasten
                // sagt nicht, ob die Rechnung fehlt oder das Deck.
                _handStatsHinweis(el,
                    'Er\u00f6ffnungshand: noch keine Karten im Deck \u2014 die Rechnung startet ab der ersten Karte.',
                    'Opening hand: no cards in the deck yet \u2014 the calculation starts with the first card.');
                return;
            }
            // Count Basic Pokémon using the card database
            let basicCount = 0;
            let unbekannt = 0;
            const db = Array.isArray(window.allCardsDatabase) ? window.allCardsDatabase : [];
            if (!db.length) {
                // Ohne Kartenarten gibt es keine Basis-Pokemon-Zahl. Eine
                // 0 hier waere keine Messung, sondern eine Behauptung.
                _handStatsHinweis(el,
                    'Er\u00f6ffnungshand: die Kartendatenbank ist noch nicht geladen \u2014 ohne die Kartenarten l\u00e4sst sich die Mulligan-Chance nicht rechnen.',
                    'Opening hand: the card database has not loaded yet \u2014 without card types the mulligan chance cannot be computed.');
                return;
            }
            Object.entries(deck).forEach(([key, count]) => {
                if (count <= 0) return;
                let cardType = null;
                const setMatch = key.match(/\(([A-Z0-9-]+)\s+([^\)]+)\)$/);
                if (setMatch) {
                    const found = db.find(c => c.set === setMatch[1] && c.number === setMatch[2]);
                    if (found) cardType = found.type;
                }
                if (!cardType) {
                    const name = key.replace(/\s*\(.*\)$/, '').trim();
                    const found = db.find(c => c.name === name);
                    if (found) cardType = found.type;
                }
                if (cardType === null) { unbekannt += count; return; }
                if (cardType === 'Basic') basicCount += count;
            });
            /* ── BEFUND B7 (Pruefagent, 07.09.2026) ──────────────────────
             *
             * Die "Mulligan 100,0 %" war nicht weg, nur verschoben.
             * Gemessen: Kartendatenbank VORHANDEN, aber keine der 60
             * Deckkarten darin auffindbar -> "Basis auf der Hand 0.0 %",
             * "Mulligan 100.0 %". Die Wache prueft nur db.length === 0.
             *
             * Genau dieser Fall ist im Past-Meta-Reiter der REGELFALL beim
             * Laden: js/app-core.js (Z. 3012-3020) legt zuerst nur den
             * Standard-Chunk in window.allCardsDatabase und laedt den Rest
             * im Hintergrund nach; window.cardDBFullyLoaded wird erst am
             * Ende gesetzt. Ein Past-Meta-Deck besteht per Definition aus
             * Karten ausserhalb des Standard-Pools — die Datenbank ist also
             * da und trotzdem ist keine Karte des Decks bestimmbar.
             *
             * DIE GRENZE, hier gesetzt: es wird KEINE Prozentzahl gezeigt,
             * solange auch nur EINE Deckkarte unbestimmbar ist.
             * Begruendung: basicCount ist die einzige Groesse, aus der die
             * Mulligan-Chance folgt. Jede unbestimmbare Karte kann Basis
             * sein oder nicht; sie verschiebt das Ergebnis in BEIDE
             * Richtungen. Die frueher gezeigte Zahl unterstellte
             * stillschweigend "unbekannt = kein Basis-Pokemon" — das ist
             * keine Untergrenze, das ist eine Annahme in Prozent. Eine
             * Grenze wie "ab 90 % bestimmbar wird gerechnet" waere
             * ebenfalls eine Setzung, aber eine, die eine erfundene Zahl
             * durchlaesst. Also: alles oder ein Grund.
             *
             * Der Grund nennt beide Faelle getrennt, weil die Abhilfe eine
             * andere ist: laedt die Datenbank noch, hilft Warten; ist sie
             * vollstaendig, fehlen die Karten wirklich.
             */
            if (unbekannt > 0) {
                const vollstaendig = (window.cardDBFullyLoaded === true);
                const grundDe = vollstaendig
                    ? `Er\u00f6ffnungshand: ${unbekannt} Karten unbestimmbar (von ${N}) \u2014 diese Karten stehen nicht in der Kartendatenbank, ohne ihre Kartenart l\u00e4sst sich die Mulligan-Chance nicht rechnen.`
                    : `Er\u00f6ffnungshand: ${unbekannt} Karten unbestimmbar (von ${N}) \u2014 die Kartendatenbank ist erst teilweise geladen. Die Mulligan-Chance erscheint, sobald alle Deckkarten bestimmbar sind.`;
                const grundEn = vollstaendig
                    ? `Opening hand: ${unbekannt} cards undetermined (of ${N}) \u2014 these cards are missing from the card database; without their card type the mulligan chance cannot be computed.`
                    : `Opening hand: ${unbekannt} cards undetermined (of ${N}) \u2014 the card database is only partly loaded. The mulligan chance appears once every deck card can be determined.`;
                _handStatsHinweis(el, grundDe, grundEn);
                return;
            }
            /* Hier ist jede Deckkarte bestimmbar. Der frueher an dieser
               Stelle angehaengte Zusatz "\u00b7 N Karten unbestimmbar" ist
               damit entfallen — mitsamt dem fehlenden Leerzeichen vor dem
               Trennpunkt, das der Pruefagent als Nebenbefund gemeldet hat
               ("60 Karten\u00b7 40 Karten unbestimmbar"). */
            const _kaputtHtml = _kaputt > 0
                ? `<span style="color:#e67e22;" title="${(typeof getLang === 'function' && getLang() === 'de')
                    ? 'Diese Eintraege haben eine negative Anzahl. Sie sind nicht mitgerechnet.'
                    : 'These entries carry a negative count. They are not included in the calculation.'}"> ${
                    (typeof getLang === 'function' && getLang() === 'de')
                        ? `\u00b7 ${_kaputt} Eintr\u00e4ge mit negativer Anzahl \u00fcbergangen`
                        : `\u00b7 ${_kaputt} entries with a negative count skipped`}</span>`
                : '';
            const probBasic = hypergeomProbAtLeastOne(N, basicCount, 7);
            const probBrick = 1 - probBasic;
            const basicColor = probBasic >= 0.90 ? '#27ae60' : probBasic >= 0.75 ? '#e67e22' : '#e74c3c';
            const brickColor = probBrick <= 0.10 ? '#27ae60' : probBrick <= 0.25 ? '#e67e22' : '#e74c3c';
            /* Bis zum 06.09.2026 stand dieser Block komplett englisch in
               der deutschen Oberflaeche — ohne data-i18n, weshalb die
               CI-Pruefung "Sprachreinheit" ihn nicht sah. "Mulligan"
               bleibt englisch: Szenesprache, angeordnet am 28.08.2026.
               Die Prozentwerte laufen jetzt ueber formatPercent, sonst
               stuende "83.7%" neben "0,66€" in derselben Ansicht. */
            const _pz = (v) => (typeof window.formatPercent === 'function')
                ? window.formatPercent(v * 100, 1)
                : (v * 100).toFixed(1) + '%';
            el.innerHTML = `<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;font-size:0.85em;">
                <span style="font-weight:600;color:#555;">&#127922; ${t('draw.openingHand')}</span>
                <span title="${t('draw.basicInHandTitle')}" style="background:${basicColor};color:white;padding:3px 12px;border-radius:12px;font-weight:700;cursor:default;">${t('draw.basicInHand')} ${_pz(probBasic)}</span>
                <span title="${t('draw.mulliganTitle')}" style="background:${brickColor};color:white;padding:3px 12px;border-radius:12px;font-weight:700;cursor:default;">${t('draw.mulliganLabel')} ${_pz(probBrick)}</span>
                <span style="color:#999;">${t('draw.basicsOfCards').replace('{b}', basicCount).replace('{n}', N)}</span>${_kaputtHtml}
            </div>`;
            el.style.display = 'block';
        }

        // ================================================================
        // PHASE 1: META SHARE CHART (CHART.JS)
        // ================================================================

        window._metaChartInstances = {};

        function renderMetaChart(sourceKey, sorted, gesamtVorgabe) {
            if (typeof Chart === 'undefined') return;
            const containerId = sourceKey + 'MetaChartSection';
            let container = document.getElementById(containerId);
            if (!container) {
                const anchor = document.getElementById(
                    sourceKey === 'cityLeague' ? 'cityLeagueContent' : 'currentMetaContent'
                );
                if (!anchor) return;
                const section = document.createElement('div');
                section.id = containerId;
                /* 29.08.2026: stand fest auf #fff und war im Dunkelmodus ein weisser
   Block. Der Token dreht mit. */
                section.style.cssText = 'padding:0 30px 20px;background:var(--bg-white);';
                section.innerHTML = `
                    <details open style="border:1px solid var(--line);border-radius:10px;overflow:hidden;margin-top:10px;">
                        <summary style="background:linear-gradient(135deg,var(--solid-info),#764ba2);color:white;padding:12px 20px;cursor:pointer;font-weight:700;font-size:1em;list-style:none;display:flex;justify-content:space-between;align-items:center;">
                            ${t('chart.metaShareTitle')} <span style="font-size:0.8em;opacity:0.8;">${t('chart.toggle')}</span>
                        </summary>
                        <div style="padding:20px;display:flex;gap:20px;flex-wrap:wrap;justify-content:center;align-items:center;">
                            <div style="position:relative;width:260px;height:260px;flex-shrink:0;"><canvas id="${sourceKey}DonutChart"></canvas></div>
                            <div style="flex:1;min-width:300px;height:260px;"><canvas id="${sourceKey}BarChart"></canvas></div>
                        </div>
                    </details>`;
                anchor.insertAdjacentElement('afterend', section);
                container = section;
            }
            // Destroy old chart instances before re-creating
            if (window._metaChartInstances[sourceKey + 'Donut']) {
                window._metaChartInstances[sourceKey + 'Donut'].destroy();
                window._metaChartInstances[sourceKey + 'Donut'] = null;
            }
            if (window._metaChartInstances[sourceKey + 'Bar']) {
                window._metaChartInstances[sourceKey + 'Bar'].destroy();
                window._metaChartInstances[sourceKey + 'Bar'] = null;
            }
            const alle = (sorted || []);
            const zahl = d => parseInt(d.new_count || d.count || 0) || 0;
            // Der Nenner ist das ganze Feld, nicht der Bildausschnitt. Bis zum
            // 20.08.2026 teilte der Tooltip durch die Summe der gezeigten zwoelf
            // und meldete deshalb fast doppelte Anteile: Mega Excadrill 12,4 %
            // im Donut gegen 7,75 % in der Tabelle daneben, in der City League
            // Faktor 1,98. Der Rest steht jetzt als eigenes Segment da, damit
            // der Kreis weiter auf 100 % aufgeht und die Zahl zur Tabelle passt.
            // gesamtVorgabe: die City League listet jedes Deck einzeln, dort IST
            // die Summe das Feld. Das globale Meta listet nur benannte
            // Archetypen; Limitless fuehrt den Rest als "Other" und der Scraper
            // wirft ihn weg. Der Aufrufer reicht deshalb die Feldgroesse durch,
            // damit der Donut dieselbe Zahl zeigt wie die Tabelle daneben.
            const gesamtRoh = alle.reduce((a, d) => a + zahl(d), 0);
            const gesamt = (gesamtVorgabe > gesamtRoh) ? Math.round(gesamtVorgabe) : gesamtRoh;
            const top = alle.slice(0, 12);
            const labels = top.map(d => d.archetype || d.main || 'Unknown');
            const counts = top.map(d => zahl(d));
            const PALETTE = ['#6c5ce7','#0984e3','#00b894','#fdcb6e','#e17055','#d63031','#a29bfe','#55efc4','#ffeaa7','#fab1a0','#81ecec','#fd79a8'];
            const rest = gesamt - counts.reduce((a, b) => a + b, 0);
            const donutLabels = rest > 0 ? labels.concat([t('chart.otherShare')]) : labels;
            const donutCounts = rest > 0 ? counts.concat([rest]) : counts;
            const donutFarben = rest > 0 ? PALETTE.concat(['#c8ccd4']) : PALETTE;
            const donutCtx = document.getElementById(sourceKey + 'DonutChart');
            if (donutCtx) {
                window._metaChartInstances[sourceKey + 'Donut'] = new Chart(donutCtx, {
                    type: 'doughnut',
                    data: { labels: donutLabels, datasets: [{ data: donutCounts, backgroundColor: donutFarben, borderWidth: 2, borderColor: '#fff' }] },
                    options: {
                        responsive: true,
                        maintainAspectRatio: true,
                        plugins: {
                            legend: { display: false },
                            tooltip: { callbacks: { label: (ctx) => {
                                const loc = (typeof window.getLang === 'function' && window.getLang() === 'de') ? 'de-DE' : 'en-US';
                                const anteil = gesamt > 0 ? (ctx.parsed / gesamt) * 100 : 0;
                                // formatPercent, nicht toFixed: in der deutschen
                                // Oberflaeche gehoert ein Komma und ein Leerzeichen
                                // vor das Prozentzeichen.
                                const pct = (typeof window.formatPercent === 'function')
                                    ? window.formatPercent(anteil, 1) : anteil.toFixed(1) + '%';
                                const von = `${ctx.parsed.toLocaleString(loc)} / ${gesamt.toLocaleString(loc)}`;
                                return ` ${ctx.label}: ${von} (${pct})`;
                            }}}
                        }
                    }
                });
            }
            const barCtx = document.getElementById(sourceKey + 'BarChart');
            if (barCtx) {
                window._metaChartInstances[sourceKey + 'Bar'] = new Chart(barCtx, {
                    type: 'bar',
                    data: { labels, datasets: [{ label: t('chart.deckCount'), data: counts, backgroundColor: PALETTE, borderRadius: 4, borderSkipped: false }] },
                    options: {
                        indexAxis: 'y',
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: { legend: { display: false } },
                        scales: {
                            x: { beginAtZero: true, grid: { color: '#f0f0f0' } },
                            y: { ticks: { font: { size: 11 } } }
                        }
                    }
                });
            }
        }

        // ── i18n: re-render meta charts on language change ──────
        document.addEventListener('languageChanged', () => {
            ['cityLeague', 'currentMeta'].forEach(key => {
                const container = document.getElementById(key + 'MetaChartSection');
                if (container) container.remove();
            });
            // Charts will be recreated next time the tab is rendered or data displayed
        });