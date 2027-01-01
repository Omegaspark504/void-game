import { audio } from '../../systems/AudioSystem';

// Shared hover/click feedback for menu buttons.
export const uiSound = {
  onMouseEnter: () => audio.play('uiHover', { rate: 1 }),
  onClickCapture: () => audio.play('uiClick', { rate: 1 }),
};
