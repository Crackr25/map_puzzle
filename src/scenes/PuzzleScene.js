import Phaser from 'phaser';
import regionData from '../data/regions.json';
import factsData from '../data/facts.json';

export default class PuzzleScene extends Phaser.Scene {
    constructor() {
        super('PuzzleScene');
    }

    preload() {
        // Load background guide
        this.load.image('background_guide', '/assets/regions_new/full_map_guide.png');

        // Load region pieces based on imported data
        regionData.forEach(region => {
            this.load.image(region.id, region.image);
        });
    }

    create() {
        console.log("PuzzleScene: create() called");

        // --- Constants ---
        this.SNAP_THRESHOLD = 30;
        this.totalPieces = regionData.length;
        this.lockedPieces = 0;
        this.hintsLeft = 3; // Max hints
        this.startTime = 0;
        this.timerEvent = null;
        this.isGameActive = true;
        this.lastClickTime = 0; // For double-click detection

        // --- Setup Background ---
        const bg = this.add.image(this.cameras.main.centerX, this.cameras.main.centerY, 'background_guide');
        bg.setAlpha(0.2);

        // Scale background
        const scaleX = (this.cameras.main.width * 0.9) / bg.width;
        const scaleY = (this.cameras.main.height * 0.9) / bg.height;
        const scale = Math.min(scaleX, scaleY);
        bg.setScale(scale);

        this.mapCenter = { x: this.cameras.main.centerX, y: this.cameras.main.centerY };
        this.mapScale = scale;

        // --- Create Pieces ---
        this.pieces = [];
        const shuffledRegions = [...regionData].sort(() => Math.random() - 0.5);

        shuffledRegions.forEach((region) => {
            const correctX = this.mapCenter.x + (region.correctX * this.mapScale);
            const correctY = this.mapCenter.y + (region.correctY * this.mapScale);

            const startX = Phaser.Math.Between(50, this.cameras.main.width - 50);
            const startY = Phaser.Math.Between(50, this.cameras.main.height - 50);

            const piece = this.add.image(startX, startY, region.id);
            piece.setScale(this.mapScale);
            piece.setInteractive();
            this.input.setDraggable(piece);

            piece.setData('correctX', correctX);
            piece.setData('correctY', correctY);
            piece.setData('id', region.id);
            piece.setData('name', region.name);
            piece.setData('locked', false);

            // Double-click handler for hints
            piece.on('pointerdown', () => {
                const currentTime = Date.now();
                if (currentTime - this.lastClickTime < 300) {
                    this.useHint(piece);
                }
                this.lastClickTime = currentTime;
            });

            this.pieces.push(piece);
        });

        // --- Event Listeners ---
        this.input.on('dragstart', (pointer, gameObject) => {
            if (gameObject.getData('locked') || !this.isGameActive) return;
            this.children.bringToTop(gameObject);
            gameObject.setAlpha(0.8);
            gameObject.setScale(this.mapScale * 1.1);
        });

        this.input.on('drag', (pointer, gameObject, dragX, dragY) => {
            if (gameObject.getData('locked') || !this.isGameActive) return;
            gameObject.x = dragX;
            gameObject.y = dragY;
        });

        this.input.on('dragend', (pointer, gameObject) => {
            if (gameObject.getData('locked') || !this.isGameActive) return;
            gameObject.setAlpha(1);
            gameObject.setScale(this.mapScale);
            this.checkSnap(gameObject);
        });

        // --- UI Integration ---
        this.time.delayedCall(100, () => {
            this.setupUI();
        });
    }

    useHint(piece) {
        if (!this.isGameActive || piece.getData('locked') || this.hintsLeft <= 0) return;

        this.hintsLeft--;
        this.updateHintsUI();

        // Auto-solve the piece
        const correctX = piece.getData('correctX');
        const correctY = piece.getData('correctY');

        this.tweens.add({
            targets: piece,
            x: correctX,
            y: correctY,
            duration: 500,
            ease: 'Power2',
            onComplete: () => {
                this.checkSnap(piece);
            }
        });
    }

    setupUI() {
        this.updateProgressUI(0, this.totalPieces);
        this.updateTimerUI("00:00");
        this.updateHintsUI();
        this.hideWinModal();
        this.hideFactToast();
        this.hideRegionName();

        this.startTime = Date.now();
        if (this.timerEvent) this.timerEvent.remove();

        this.timerEvent = this.time.addEvent({
            delay: 1000,
            callback: this.onTimerTick,
            callbackScope: this,
            loop: true
        });

        const resetBtn = document.getElementById('reset-btn');
        if (resetBtn) {
            const newBtn = resetBtn.cloneNode(true);
            resetBtn.parentNode.replaceChild(newBtn, resetBtn);
            newBtn.onclick = () => this.restartGame();
        }

        const playAgainBtn = document.getElementById('play-again-btn');
        if (playAgainBtn) {
            const newBtn = playAgainBtn.cloneNode(true);
            playAgainBtn.parentNode.replaceChild(newBtn, playAgainBtn);
            newBtn.onclick = () => this.restartGame();
        }
    }

    updateHintsUI() {
        const hintsEl = document.getElementById('hints');
        if (hintsEl) hintsEl.innerText = this.hintsLeft;
    }

    onTimerTick() {
        if (!this.isGameActive) return;
        const elapsed = Date.now() - this.startTime;
        const seconds = Math.floor((elapsed / 1000) % 60);
        const minutes = Math.floor((elapsed / 1000 / 60));
        const timeString = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
        this.updateTimerUI(timeString);
    }

    updateTimerUI(timeString) {
        const timerEl = document.getElementById('timer');
        if (timerEl) timerEl.innerText = timeString;
    }

    updateProgressUI(current, total) {
        const progressEl = document.getElementById('progress');
        if (progressEl) progressEl.innerText = `${current} / ${total}`;
    }

    showWinModal(finalTime) {
        const modal = document.getElementById('win-modal');
        const finalTimeEl = document.getElementById('final-time');
        if (finalTimeEl) finalTimeEl.innerText = finalTime;
        if (modal) modal.classList.add('visible');
    }

    hideWinModal() {
        const modal = document.getElementById('win-modal');
        if (modal) modal.classList.remove('visible');
    }

    showFactToast(fact) {
        const toast = document.getElementById('fact-toast');
        const textEl = document.getElementById('fact-text');

        if (toast && textEl) {
            textEl.innerText = fact;
            toast.classList.add('visible');

            // Hide after 4 seconds
            if (this.toastTimer) this.toastTimer.remove();
            this.toastTimer = this.time.delayedCall(4000, () => {
                toast.classList.remove('visible');
            });
        }
    }

    hideFactToast() {
        const toast = document.getElementById('fact-toast');
        if (toast) toast.classList.remove('visible');
    }

    showRegionName(name) {
        const toast = document.getElementById('region-name-toast');
        if (toast) {
            toast.innerText = name;
            toast.classList.add('visible');

            if (this.regionNameTimer) this.regionNameTimer.remove();
            this.regionNameTimer = this.time.delayedCall(2000, () => {
                toast.classList.remove('visible');
            });
        }
    }

    hideRegionName() {
        const toast = document.getElementById('region-name-toast');
        if (toast) toast.classList.remove('visible');
    }

    checkSnap(piece) {
        const correctX = piece.getData('correctX');
        const correctY = piece.getData('correctY');
        const dist = Phaser.Math.Distance.Between(piece.x, piece.y, correctX, correctY);

        if (dist <= this.SNAP_THRESHOLD) {
            piece.x = correctX;
            piece.y = correctY;
            piece.disableInteractive();
            piece.setData('locked', true);

            this.tweens.add({
                targets: piece,
                scale: { from: this.mapScale * 1.2, to: this.mapScale },
                duration: 200,
                ease: 'Back.out'
            });

            piece.setTint(0x00ff00);
            this.time.delayedCall(300, () => piece.clearTint());

            this.lockedPieces++;
            this.updateProgressUI(this.lockedPieces, this.totalPieces);

            // Show Region Name
            const regionName = piece.getData('name');
            this.showRegionName(regionName);

            // Show a random fact
            const randomFact = Phaser.Utils.Array.GetRandom(factsData);
            this.showFactToast(randomFact);

            this.checkWinCondition();
        }
    }

    checkWinCondition() {
        if (this.lockedPieces >= this.totalPieces) {
            this.winGame();
        }
    }

    winGame() {
        this.isGameActive = false;
        if (this.timerEvent) this.timerEvent.remove();

        const elapsed = Date.now() - this.startTime;
        const seconds = Math.floor((elapsed / 1000) % 60);
        const minutes = Math.floor((elapsed / 1000 / 60));
        const timeString = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;

        this.showWinModal(timeString);
        this.cameras.main.flash(500);
    }

    restartGame() {
        this.scene.restart();
    }
}
