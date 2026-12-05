// Keyboard + mouse input: WASD/arrows to drive, Space or click to drill/scan,
// B to drop a beacon, Enter to start, R to restart.

/** Create the input state and attach listeners to the window and canvas. */
export function createInput(canvas) {
  const input = {
    keys: new Set(),
    mouse: { x: 0, y: 0, clicked: false, down: false },
    /** True while a drive key is held. */
    get left() {
      return this.keys.has('ArrowLeft') || this.keys.has('KeyA');
    },
    get right() {
      return this.keys.has('ArrowRight') || this.keys.has('KeyD');
    },
    get up() {
      return this.keys.has('ArrowUp') || this.keys.has('KeyW');
    },
    /** Edge-triggered actions, consumed once per press. */
    pressed: new Set(),
    /** Did the player press this action key since the last consume? */
    consume(code) {
      if (this.pressed.has(code)) {
        this.pressed.delete(code);
        return true;
      }
      return false;
    },
    /** A click position in canvas pixels, consumed once. */
    consumeClick() {
      if (!this.mouse.clicked) return null;
      this.mouse.clicked = false;
      return { x: this.mouse.x, y: this.mouse.y };
    },
  };

  const onKeyDown = (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (!e.repeat) input.pressed.add(e.code);
    input.keys.add(e.code);
  };
  const onKeyUp = (e) => input.keys.delete(e.code);
  const onBlur = () => input.keys.clear();
  const onMouseMove = (e) => {
    const rect = canvas.getBoundingClientRect();
    input.mouse.x = (e.clientX - rect.left) * (canvas.width / rect.width);
    input.mouse.y = (e.clientY - rect.top) * (canvas.height / rect.height);
  };
  const onMouseDown = (e) => {
    onMouseMove(e);
    input.mouse.down = true;
    input.mouse.clicked = true;
  };
  const onMouseUp = () => {
    input.mouse.down = false;
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
  }
  return input;
}
