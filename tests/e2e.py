from playwright.sync_api import sync_playwright
BASE = 'http://localhost:3999/'
res = []
def check(n, ok): res.append(ok); print(('PASS  ' if ok else 'FAIL  ') + n)
with sync_playwright() as p:
    b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    errs = []
    def page():
        pg = b.new_page(viewport={'width': 1300, 'height': 900})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(BASE); pg.wait_for_timeout(300); return pg
    # Online: two players quick-match
    A = page(); B = page()
    A.evaluate("showOnlineMenu(); withWS(() => send({type:'queue', count:2}))")
    B.evaluate("showOnlineMenu(); withWS(() => send({type:'queue', count:2}))")
    A.wait_for_timeout(1200); B.wait_for_timeout(300)
    check('quick match starts for both players', A.evaluate('S && S.online') is True and B.evaluate('S && S.online') is True)
    check('seats are assigned 0 and 1', A.evaluate('S.seat') == 0 and B.evaluate('S.seat') == 1)
    # Server-checked move: A builds a wire next to its hub
    A.evaluate("dispatch({type:'build', i:11, key:'wire'})"); A.wait_for_timeout(400)
    check('move echoed to the other player', B.evaluate('!!S.cells[11]') is True)
    # Refresh A: should rejoin the same seat with the game state
    A.reload(); A.wait_for_timeout(1200)
    check('refresh reconnects to the same seat', A.evaluate('S && S.online && S.seat') == 0)
    check('board restored after refresh', A.evaluate('!!S.cells[11]') is True)
    # Undo online: A undoes its wire
    A.evaluate("undo()"); A.wait_for_timeout(400)
    check('online undo removes the wire for both players', A.evaluate('!S.cells[11]') is True and B.evaluate('!S.cells[11]') is True)
    # Computer game with replay
    C = page()
    C.evaluate("showBotMenu(); botLevel='hard'; botCount=2; document.getElementById('startBot').click()")
    C.wait_for_timeout(300)
    check('computer game starts with a bot seat', C.evaluate('S.bots && S.bots[1] === true') is True)
    C.evaluate("dispatch({type:'end'})")
    C.wait_for_timeout(3000)
    check('computer takes turns on its own', C.evaluate('S.turn') in (0, 1) and C.evaluate('actionLog.length') > 3)
    C.evaluate("(()=>{ for (let k=0;k<4000 && !S.over;k++) { if (S.turn===0) { dispatch({type:'end'}); } else { botTurn(); } } })()")
    C.evaluate("hideOverlay()")
    C.evaluate("endGame()")
    check('game-over screen has a replay button', C.evaluate("!!document.getElementById('replay')") is True)
    n = C.evaluate('actionLog.length')
    C.evaluate("document.getElementById('replay').click()")
    C.wait_for_timeout(1500)
    check('replay restarts from round 1', C.evaluate('S.round') <= 2)
    check('no page errors', not errs)
    print('errors:', errs[:3])
    b.close()
print(f'{sum(res)}/{len(res)} checks passed')
