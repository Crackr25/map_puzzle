import Phaser from 'phaser';
import PuzzleScene from './scenes/PuzzleScene';

const config = {
    type: Phaser.AUTO,
    width: window.innerWidth, // Responsive width
    height: window.innerHeight, // Responsive height
    parent: 'app',
    backgroundColor: '#87CEEB', // Sky blue background
    scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.CENTER_BOTH
    },
    scene: [PuzzleScene]
};

const game = new Phaser.Game(config);
