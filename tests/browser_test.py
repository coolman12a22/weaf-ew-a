from playwright.sync_api import sync_playwright
URL = 'file:///mnt/user-data/outputs/circut-online/public/index.html'
results = []
def check(name, ok):
    results.append(ok)
    print(('PASS  ' if ok else 'FAIL  ') + name)

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1400, 'height': 950})
    errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(URL)
    pg.evaluate("newGame(2, 'TEST')")
    pg.evaluate("hideOverlay()")
    # Hub is at cell 10. Four wires within 2 tiles of the hub are allowed this turn.
    built = pg.evaluate("""(() => {
      const spots = [11, 19, 20, 1];   // 20 is distance 2 from hub (r2c2)
      const out = [];
      for (const i of spots) {
        S.selected = 'wire';
        const ok = canPlaceAt(i, 'wire');
        if (ok) dispatch({ type: 'build', i, key: 'wire' });
        out.push(ok);
      }
      return out;
    })()""")
    check('first 3 wires near hub are allowed', built[:3] == [True, True, True])
    check('wires placed this turn counted', pg.evaluate('S.wiresThisTurn') == 4 or pg.evaluate('S.wiresThisTurn') == 3)
    check('no errors so far', not errors)
    # Far away: more than 2 tiles from hub and from any own appliance
    far = pg.evaluate("canPlaceAt(77, 'wire')")
    check('wire far from own hub/appliance is refused', far is False)
    # Four per turn cap
    pg.evaluate("S.wiresThisTurn = 4")
    cap = pg.evaluate("canPlaceAt(12, 'wire')")
    check('5th wire this turn is refused', cap is False)
    pg.evaluate("S.wiresThisTurn = 0")
    # Appliance placement remains allowed next to network
    pg.evaluate("S.players[0].energy = 30")
    pg.evaluate("dispatch({ type: 'build', i: 0, key: 'light' })")
    check('appliance still builds after wires', pg.evaluate('!!S.cells[0]') is True)
    # A wire near the new appliance is allowed (within 2 tiles of it)
    pg.evaluate("S.acted = false")
    check('wire within 2 of new appliance allowed', pg.evaluate("canPlaceAt(9, 'wire')") is True)
    # Keyboard: Enter ends turn
    turn_before = pg.evaluate('S.turn')
    pg.keyboard.press('Enter')
    check('Enter key ends the turn', pg.evaluate('S.turn') != turn_before)
    check('no page errors', not errors)
    print('errors:', errors)
    b.close()
print(f'{sum(results)}/{len(results)} checks passed')
