from playwright.sync_api import sync_playwright
URL = 'file:///mnt/user-data/outputs/circut-online/public/index.html'
OUT = '/mnt/user-data/outputs/circut-online/snapshots'

HELPERS = r"""
window.pickBuild = function (key) {
  for (let i = 0; i < 81; i++) {
    if (canPlaceAt(i, key)) { dispatch({ type: 'build', i, key }); return true; }
  }
  return false;
};
window.playTurn = function () {
  if (S.over) return;
  for (let k = 0; k < 4; k++) pickBuild('wire');
  const order = ['solar', 'light', 'fan', 'fridge', 'light', 'computer', 'wind'];
  for (const k of order) {
    if (!S.acted && canAfford(TYPES[k].cost) && pickBuild(k)) break;
  }
  if (!S.over) dispatch({ type: 'end' });
};
"""

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1400, 'height': 950})
    errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(URL)
    pg.wait_for_timeout(300)
    pg.screenshot(path=f'{OUT}/01-menu.png')

    pg.evaluate("newGame(3, 'CIRC-DEMO')")
    pg.add_script_tag(content=HELPERS)
    pg.evaluate("hideOverlay()")
    # Six full rounds (3 turns each) so the board has real structure.
    for _ in range(18):
        pg.evaluate("playTurn()")
    pg.evaluate("hideOverlay()")
    pg.evaluate("S.selected = null; S.mode = null; render()")
    pg.wait_for_timeout(200)
    pg.screenshot(path=f'{OUT}/02-midgame.png')
    pg.locator('#boardWrap').screenshot(path=f'{OUT}/board-midgame.png')

    # Round summary: the popup shows after each round ends.
    pg.evaluate("playTurn()"); pg.evaluate("playTurn()"); pg.evaluate("playTurn()")
    pg.wait_for_timeout(200)
    pg.screenshot(path=f'{OUT}/03-round-summary.png')
    pg.evaluate("hideOverlay()")

    # Tooltip on a powered appliance.
    tile = pg.evaluate("(() => { for (let i=0;i<81;i++) if (S.cells[i] && isUser(S.cells[i].type)) return i; return -1; })()")
    if tile >= 0:
        pg.locator('#board .tile').nth(tile).hover()
        pg.wait_for_timeout(150)
        pg.screenshot(path=f'{OUT}/04-tooltip.png')

    # Finish the game for the end screen.
    guard = 0
    while not pg.evaluate("S.over") and guard < 200:
        pg.evaluate("playTurn()")
        pg.evaluate("if (document.getElementById('overlay').style.display==='flex') hideOverlay()")
        guard += 1
    pg.wait_for_timeout(200)
    pg.screenshot(path=f'{OUT}/05-game-over.png')
    print('game over:', pg.evaluate("S.over"), 'round', pg.evaluate("S.round"))
    print('errors:', errors)
    b.close()
print('snapshots written')
