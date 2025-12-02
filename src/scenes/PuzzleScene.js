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
        this.load.image('satellite_map', '/assets/regions_new/satellite_map.png');

        // Load region pieces based on imported data
        regionData.forEach(region => {
            this.load.image(region.id, region.image);
        });

        // Load Audio
        this.load.audio('pickup', '/assets/sounds/pickup.mp3');
        this.load.audio('drop', '/assets/sounds/drop.mp3');
        this.load.audio('snap', '/assets/sounds/snap.mp3');
        this.load.audio('win', '/assets/sounds/win.mp3');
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



        // --- Create Land Mask (for Dim Background) ---
        // This removes the sea background from the dim satellite map
        const landMaskTexture = this.make.renderTexture({
            x: 0,
            y: 0,
            width: this.cameras.main.width,
            height: this.cameras.main.height
        }, false);
        landMaskTexture.setOrigin(0, 0);

        // We will populate this land mask after creating pieces, 
        // or we can iterate regionData now since we have it.
        // Let's iterate regionData to draw the full map shape.

        // Note: We need to use the same scale as the pieces will use.
        // The pieces use 'this.mapScale' which is 'scale'.



        const landMask = landMaskTexture.createBitmapMask();
        // bgDim.setMask(landMask); // DEBUG: Disable mask to check bgDim visibility



        // Keep original guide visible
        bg.setVisible(true);

        this.mapCenter = { x: this.cameras.main.centerX, y: this.cameras.main.centerY };
        this.mapScale = scale;

        // --- JUICE: Particle System ---
        // Create a simple texture for particles if not exists
        if (!this.textures.exists('particle')) {
            const graphics = this.make.graphics({ x: 0, y: 0, add: false });
            graphics.fillStyle(0xffffff, 1);
            graphics.fillCircle(4, 4, 4);
            graphics.generateTexture('particle', 8, 8);
        }

        // Snap Particles
        this.snapEmitter = this.add.particles(0, 0, 'particle', {
            lifespan: 600,
            speed: { min: 100, max: 200 },
            scale: { start: 1, end: 0 },
            alpha: { start: 1, end: 0 },
            tint: [0xff0000, 0x00ff00, 0x0000ff, 0xffff00],
            emitting: false
        });
        this.snapEmitter.setDepth(1000);

        // --- AMBIENT: Clouds/Waves ---
        if (!this.textures.exists('cloud')) {
            const graphics = this.make.graphics({ x: 0, y: 0, add: false });
            graphics.fillStyle(0xffffff, 1);
            // Fluffier cloud texture
            graphics.fillCircle(25, 25, 25);
            graphics.fillCircle(50, 20, 30);
            graphics.fillCircle(80, 25, 25);
            graphics.fillCircle(40, 40, 20);
            graphics.fillCircle(70, 40, 20);
            graphics.generateTexture('cloud', 110, 70);
        }

        this.clouds = [];

        // Layer 1: Back (Small, Slow, Low Opacity)
        this.createCloudLayer(5, 0.5, 0.05, 10); // count, scale, alpha, speed

        // Layer 2: Mid (Medium, Medium, Medium Opacity)
        this.createCloudLayer(4, 1.0, 0.1, 20);

        // Layer 3: Front (Large, Fast, Very Low Opacity - Fog)
        this.createCloudLayer(3, 2.5, 0.03, 30);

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

            // JUICE: Shadow Effect
            const shadow = this.add.image(gameObject.x + 10, gameObject.y + 10, gameObject.texture.key);
            shadow.setScale(this.mapScale * 1.1);
            shadow.setTint(0x000000);
            shadow.setAlpha(0.3);
            shadow.setDepth(gameObject.depth - 1);
            gameObject.setData('shadow', shadow);

            // JUICE: Audio
            this.playSound('pickup');
        });

        this.input.on('drag', (pointer, gameObject, dragX, dragY) => {
            if (gameObject.getData('locked') || !this.isGameActive) return;
            gameObject.x = dragX;
            gameObject.y = dragY;

            // Update shadow position
            const shadow = gameObject.getData('shadow');
            if (shadow) {
                shadow.x = dragX + 10;
                shadow.y = dragY + 10;
            }
        });

        this.input.on('dragend', (pointer, gameObject) => {
            if (gameObject.getData('locked') || !this.isGameActive) return;
            gameObject.setAlpha(1);
            gameObject.setScale(this.mapScale);

            // Remove shadow
            const shadow = gameObject.getData('shadow');
            if (shadow) {
                shadow.destroy();
                gameObject.setData('shadow', null);
            }

            // JUICE: Audio
            this.playSound('drop');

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

        const shuffleBtn = document.getElementById('shuffle-btn');
        if (shuffleBtn) {
            const newBtn = shuffleBtn.cloneNode(true);
            shuffleBtn.parentNode.replaceChild(newBtn, shuffleBtn);
            newBtn.onclick = () => this.shuffleMissingPieces();
        }
    }

    shuffleMissingPieces() {
        if (!this.isGameActive) return;

        this.pieces.forEach(piece => {
            if (!piece.getData('locked')) {
                const startX = Phaser.Math.Between(50, this.cameras.main.width - 50);
                const startY = Phaser.Math.Between(50, this.cameras.main.height - 50);

                this.tweens.add({
                    targets: piece,
                    x: startX,
                    y: startY,
                    duration: 500,
                    ease: 'Power2'
                });
            }
        });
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
            this.time.delayedCall(300, () => {
                piece.clearTint();
            });

            // JUICE: Snap Particles
            this.snapEmitter.explode(20, piece.x, piece.y);

            // JUICE: Audio
            this.playSound('snap');

            this.lockedPieces++;
            this.updateProgressUI(this.lockedPieces, this.totalPieces);

            // Show Region Name
            const regionName = piece.getData('name');
            this.showRegionName(regionName);

            // Show a random fact or specific fact
            const regionId = piece.getData('id');
            let fact = factsData[regionId];

            if (!fact) {
                fact = Phaser.Utils.Array.GetRandom(factsData.general);
            }

            this.showFactToast(fact);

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

        // JUICE: Win Confetti
        const confetti = this.add.particles(0, 0, 'particle', {
            x: { min: 0, max: this.cameras.main.width },
            y: -50,
            lifespan: 4000,
            speedY: { min: 100, max: 300 },
            scale: { start: 1, end: 0.5 },
            rotate: { min: 0, max: 360 },
            tint: [0xff0000, 0x00ff00, 0x0000ff, 0xffff00, 0xff00ff, 0x00ffff],
            frequency: 50,
            gravityY: 100
        });
        confetti.setDepth(2000);

        // JUICE: Audio
        this.playSound('win');
    }

    restartGame() {
        this.scene.restart();
    }

    createCloudLayer(count, scale, alpha, speed) {
        for (let i = 0; i < count; i++) {
            const x = Phaser.Math.Between(0, this.cameras.main.width);
            const y = Phaser.Math.Between(0, this.cameras.main.height);
            const cloud = this.add.image(x, y, 'cloud');
            cloud.setAlpha(alpha);
            cloud.setScale(scale);
            cloud.setDepth(-1); // Behind everything

            // Store speed in the cloud object for update loop
            cloud.setData('speed', speed * Phaser.Math.FloatBetween(0.8, 1.2));

            this.clouds.push(cloud);
        }
    }

    update(time, delta) {
        // Drifting Clouds
        if (this.clouds) {
            this.clouds.forEach(cloud => {
                const speed = cloud.getData('speed');
                cloud.x += speed * (delta / 1000);

                // Wrap around
                if (cloud.x > this.cameras.main.width + 100) {
                    cloud.x = -100;
                    cloud.y = Phaser.Math.Between(0, this.cameras.main.height);
                }
            });
        }
    }

    playSound(key) {
        if (this.cache.audio.exists(key)) {
            console.log(`Playing sound: ${key}`);
            this.sound.play(key);
        } else {
            console.warn(`Sound not found in cache: ${key}`);
        }
    }
}
