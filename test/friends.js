// Friends. Run: node test/friends.js (needs Playwright + Chromium).
// Two accounts on one stand-in Firestore (test/support/firebase.js, which follows firestore.rules): Ana turns sharing on
// and picks a username, Bea finds her by it and asks, Ana accepts, the board ranks them by their own targets, Bea cheers
// Ana's workout and Ana cheers back from Today, both finishing the week shows once, then removing and turning sharing off take everything down. Requests are refused while the
// other doesn't share; a request can be cancelled and declined (which holds the sender back), a username changed,
// and a username link opens it in Friends. Shared data never holds loads, reps or RIR.
import assert from 'node:assert/strict';
import open, {launch} from './support/app.js';
import fakeFirebase from './support/firebase.js';
import GYMS from './support/gyms.js';

const cfg = {
  days: [0, 1, 2, 3, 4, 5, 6].map((d) => ({g: 'home', s: [1, 2, 4, 5].includes(d) ? 'pref' : 'rest'})),
  gyms: GYMS,
  on: {},
  skip: {},
  keep: {},
  steps: {},
  gym: {},
  setup: {},
  eqv: 2,
};
const set = {load: 135, reps: 5, rir: 1, ts: 1};
const workout = {
  id: 's_2026-12-17_UA',
  tpl: 'UA',
  date: '2026-12-17',
  gym: 'home',
  log: {'UA:0': [set, set], 'UA:1': [set]},
  done: true,
  started: Date.parse('2026-12-17T09:00:00'),
  finished: Date.parse('2026-12-17T09:48:00'),
  blk: 'a1',
  micro: 1,
};
const docs = {
  'data/users/u1/cfg': {j: JSON.stringify(cfg)},
  ['data/users/u1/' + workout.id]: {j: JSON.stringify(workout)},
  'data/users/u2/cfg': {j: JSON.stringify(cfg)},
};

(async () => {
  const browser = await launch();
  try {
    const p = await browser.newPage({viewport: {width: 320, height: 568}, hasTouch: true});
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => m.text().startsWith('overflow') && console.log(m.text()));
    // fixed Date, timers on the page's clock: fastForward fires the app's own delays at once
    await p.clock.setFixedTime(new Date('2026-12-18T10:00:00'));
    await p.addInitScript(fakeFirebase, {uid: 'u1', docs});
    const tap = (selector) => p.locator(selector).first().tap();
    const stored = () => p.evaluate(() => JSON.parse(sessionStorage.getItem('fbDocs')));
    const sheet = (title) =>
      p
        .waitForFunction((t) => document.querySelector('#sheetTitle')?.textContent === t, title, {timeout: 5000})
        .catch(async () => {
          const now = await p.evaluate(() => [
            document.querySelector('#sheetTitle')?.textContent,
            document.querySelector('dialog[open] .note.problem')?.textContent,
          ]);
          throw new Error(`sheet "${title}" never showed: ${JSON.stringify(now)}`);
        });
    // the dialog stays open until its closing slide ends (SheetHost.svelte)
    const sheetClosed = () => p.waitForFunction(() => !document.querySelector('dialog[open]'));
    const fits = () =>
      p.evaluate(() => {
        const dialog = document.querySelector('dialog[open]');
        dialog
          .getAnimations({subtree: true})
          .forEach((a) => a.effect?.getComputedTiming().endTime !== Infinity && a.finish());
        const over = [...dialog.querySelectorAll('*')].filter(
          (x) => x.getBoundingClientRect().right > innerWidth + 0.5,
        );
        if (over.length)
          console.log(
            'overflow',
            over.map((x) => x.outerHTML.slice(0, 120) + ' ' + x.getBoundingClientRect().right),
          );
        return !over.length;
      });
    // another account on the same stand-in: the device copy belongs to the one signed in
    const become = async (uid) => {
      await p.evaluate((uid) => sessionStorage.setItem('fbUser', uid), uid);
      await p.goto(new URL(p.url()).origin + '/?as=' + uid);
      await p.waitForFunction(() => window.T && !T.ui.booting && T.ui.serverData);
    };
    // cheers and friend requests are checked 3.5 s after launch (App.svelte); were that timer not set yet, it
    // still fires on time
    const checkCheersAndRequestsNow = () => p.clock.fastForward(3500);
    // the profile is published 600 ms after the last change (keepPublished)
    const publishNow = () => p.clock.fastForward(600);
    // a username is checked, and a friend looked up, a moment after typing stops (UsernameField, FindFriend)
    const typeAndLookUp = async (selector, text) => {
      await p.fill(selector, text);
      await p.clock.fastForward(450);
    };
    const openFriendsFromRing = async () => {
      await tap('#levelBtn');
      await sheet('Progress');
      await tap('#friendsLink');
      await sheet('Friends');
    };
    await open(p, {settleMs: 600});

    // a friend's profile as they wrote it: each workout and badge once (the screens key them), and nothing that can't be
    const parsed = await p.evaluate(() => {
      const recent = {id: 's_2026-12-17_UA', date: '2026-12-17', label: 'Upper A', sets: 9999, minutes: 48};
      return T.parseProfile(
        JSON.stringify({
          name: 'x',
          level: 99,
          xp: 600,
          streak: 50,
          best: 3,
          week: {monday: '2026-12-14', done: 1, target: 9},
          weekXp: 1e9,
          recent: [recent, recent, {...recent, id: 's_2026-12-16_LA'}],
          badges: ['first', 'first'],
        }),
      );
    });
    assert.deepEqual(
      parsed.recent.map((w) => w.id),
      ['s_2026-12-17_UA', 's_2026-12-16_LA'],
      'a workout listed twice shows once',
    );
    assert.deepEqual(parsed.badges, ['first']);
    assert.equal(parsed.level, 2, 'the level is the XP’s');
    assert.equal(parsed.streak, 3, 'a streak no longer than the best');
    assert.equal(parsed.week.target, 4);
    assert.equal(parsed.weekXp, 600, 'a week’s XP no more than all the XP');
    assert.equal(parsed.recent[0].sets, 100);
    // numbers and words past any real ones (counting levels up to 1e300 XP would freeze the app)
    const hostile = await p.evaluate(() => {
      const parse = (more) => {
        const shared = {...T.sharedProfile(), ...more};
        return T.parseProfile(JSON.stringify(shared));
      };
      const recent = (date) => [{id: 'x', date, label: 'A'.repeat(9000), sets: 1, minutes: 1}],
        read = parse({xp: 1e300, best: 1e15, streak: 1e15, badges: ['first', 'zzz'], recent: recent('2026-12-17')}),
        week = {done: 1, target: 4};
      return {
        read: [read.level < 1000, read.best, read.badges, read.recent[0].label.length],
        dates: [parse({recent: recent('q')}), parse({week: {...week, monday: 'zzz'}})],
        // no weeks (an older build) or made-up ones: no weeks together, and the rest still reads
        weeks: ['hhk', 'hm', 'h'.repeat(53), 7, undefined].map((weeks) => parse({weeks}).weeks ?? null),
        streak: T.streakOf(parse({best: 9, streak: 9, week: {...week, monday: '9999-01-04'}})),
      };
    });
    assert.deepEqual(hostile, {
      read: [true, 2000, ['first'], 40],
      dates: [null, null],
      weeks: ['hhk', null, null, null, null],
      streak: 0,
    });

    // weeks together and the board, from shared profiles alone
    const week = '2026-12-14',
      shares = (done, target = 4, weeks = 'hhh', monday = week) => ({week: {monday, done, target}, weeks, recent: []});
    const together = (mine, theirs) => p.evaluate((x) => T.weeksTogether(...x), [mine, theirs, week]);
    assert.equal(await together(shares(4), shares(4)), 4, 'this week counts once both finished it');
    assert.equal(await together(shares(4), shares(3)), 3, 'a week still running neither counts nor ends it');
    assert.equal(await together(shares(1, 4, 'hhkh'), shares(0, 0, 'hhhh')), 3, 'kept and rest weeks pass by');
    assert.equal(await together(shares(4), shares(4, 4, 'h')), 2, 'a missed week starts it over');
    assert.equal(await together(shares(4), shares(1, 4, 'hh', '2026-12-07')), 2, 'last week unknown: not missed');
    assert.equal(await together(shares(4), shares(4, 4, 'hh', '2026-11-30')), 0, 'no share for a whole week');
    assert.equal(await together(shares(4), {...shares(4), weeks: undefined}), 0, 'an older build');
    assert.deepEqual(
      await p.evaluate(
        ([week, entries]) =>
          T.rankBoard(
            entries.map(([name, profile]) => ({name, profile, me: name === 'me'})),
            week,
          ).map((x) => [x.name, x.place]),
        [
          week,
          [
            ['off', null],
            ['resting', shares(0, 0)],
            ['half', shares(2)],
            ['fresh', shares(0)],
            ['stale', shares(4, 4, '', '2026-12-07')],
            ['three', shares(3, 3)],
            ['me', shares(4)],
            ['extra', shares(5)],
          ],
        ],
      ),
      [
        ['me', 1],
        ['three', 1],
        ['extra', 1],
        ['half', 2],
        ['fresh', null],
        ['resting', null],
        ['stale', null],
        ['off', null],
      ],
      'ranked by share of the own target; who hasn’t started, rests or doesn’t share has no place',
    );

    // signed in and never set up: Today invites to share; the ring didn't celebrate data arriving at launch
    assert.equal(await p.locator('#levelBtn.gained').count(), 0, 'no XP glow at launch');
    await p.waitForSelector('#shareOffer');

    // Ana: Progress → Friends, sharing starts off
    await tap('#levelBtn');
    await sheet('Progress');
    await tap('#friendsLink');
    await sheet('Friends');
    assert.equal(await p.locator('#shareToggle').getAttribute('aria-checked'), 'false');
    assert.equal(await p.locator('.board').count(), 0, 'nothing but the switch while not sharing');
    await tap('#shareToggle');
    await p.waitForSelector('#shareToggle[aria-checked=true]');
    await p.waitForFunction(() => JSON.parse(sessionStorage.getItem('fbDocs'))['share/u1']);
    await publishNow();
    let shared = (await stored())['share/u1'];
    assert(shared, 'sharing publishes the profile');
    const profile = JSON.parse(shared.j);
    assert.equal(profile.name, 'Friend', 'before a username: the Google first name, else Friend');
    assert.equal(await p.locator('#shareName').count(), 0, 'one name: the username');
    assert.equal(profile.recent[0].label, 'Upper A');
    assert.equal(profile.recent[0].sets, 3);
    assert.equal(profile.recent[0].minutes, 48);
    assert.doesNotMatch(shared.j, /load|reps|rir|135/i, 'no loads, reps or RIR leave the device');
    assert.equal(profile.weeks, '', 'finished weeks since the last missed one: none yet');
    assert.equal(await p.locator('.board').count(), 0, 'no board of one');
    assert(await fits(), 'Friends fits 320 px');

    // Ana picks a username: checked as she types, Save only once it's free
    await p.waitForSelector('#handleSetup #newHandle');
    assert(await fits(), 'username setup fits 320 px');
    const status = (id) => p.locator(`#${id}Status`).innerText();
    await p.fill('#newHandle', '9ab');
    assert.equal(await status('newHandle'), 'Start with a letter');
    assert(await p.locator('#newHandleSave').isDisabled());
    await p.fill('#newHandle', 'admin');
    assert.equal(await status('newHandle'), 'Not available', 'names that pass for the app are nobody’s');
    assert(await p.locator('#newHandleSave').isDisabled());
    await typeAndLookUp('#newHandle', 'A n!a');
    assert.equal(
      await p.locator('#newHandle').inputValue(),
      'ana',
      'typed as stored: lower case, no spaces or symbols',
    );
    await p.waitForFunction(() => document.getElementById('newHandleStatus').textContent === 'Available');
    await tap('#newHandleSave');
    await p.waitForSelector('#myHandle');
    assert.equal(await p.locator('#myHandle').innerText(), '@ana');
    assert.deepEqual((await stored())['handles/ana'], {uid: 'u1', name: 'ana'});
    assert.deepEqual((await stored())['handleOf/u1'], {handle: 'ana'}, 'one username per account, named beside it');
    await publishNow();
    await p.waitForFunction(() => /"handle":"ana"/.test(JSON.parse(sessionStorage.getItem('fbDocs'))['share/u1'].j));
    const named = JSON.parse((await stored())['share/u1'].j);
    assert.equal(named.handle, 'ana');
    assert.equal(named.name, 'ana', 'friends see the username as the name');
    // no friends yet: an invitation with her username goes to the share sheet, or is copied, or says the username
    await p.waitForSelector('#sendInvite');
    assert(await fits(), 'the invitation fits 320 px');
    const inviteWith = async (share, writeText) => {
      await p.evaluate(
        ([share, writeText]) => {
          const answer = (name) => (sent) => {
            window.invited = sent;
            return name ? Promise.reject(new DOMException('', name)) : Promise.resolve();
          };
          Object.defineProperty(navigator, 'share', {configurable: true, value: answer(share)});
          Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {writeText: answer(writeText)}});
        },
        [share, writeText],
      );
      await tap('#sendInvite');
    };
    await inviteWith('NotAllowedError', 'NotAllowedError');
    await p.waitForFunction(() => /@ana/.test(document.getElementById('inviteProblem')?.textContent));
    await inviteWith('NotAllowedError', '');
    await p.waitForFunction(() => /Invitation copied/.test(document.getElementById('sendInvite').textContent));
    assert.match(await p.evaluate(() => window.invited), /@ana .*\/#u=ana$/);
    await p.waitForFunction(() => !document.getElementById('inviteProblem'));
    await inviteWith('AbortError', '');
    assert.match(await p.evaluate(() => window.invited.text), /Add me: @ana$/);

    // Bea: her own username (Ana's is taken), then finds Ana and asks
    await become('u2');
    await tap('#levelBtn');
    await sheet('Progress');
    await tap('#friendsLink');
    await sheet('Friends');
    await tap('#shareToggle');
    await p.waitForSelector('#newHandle');
    await typeAndLookUp('#newHandle', 'ana');
    await p.waitForFunction(() => document.getElementById('newHandleStatus').textContent === 'Taken. Try another.');
    assert(await p.locator('#newHandleSave').isDisabled());
    await typeAndLookUp('#newHandle', 'bea');
    await p.waitForFunction(() => document.getElementById('newHandleStatus').textContent === 'Available');
    await tap('#newHandleSave');
    await p.waitForSelector('#findFriend');
    await typeAndLookUp('#findFriend', 'nobody');
    await p.waitForSelector('#findMiss');
    assert.equal(await p.locator('#findMiss').innerText(), 'No one has that username.');
    await typeAndLookUp('#findFriend', '@bea');
    await p.waitForFunction(() => document.getElementById('findMiss')?.textContent === 'That’s you');
    await typeAndLookUp('#findFriend', '@ANA');
    await p.waitForSelector('#personCard[data-person=u1]');
    assert.match(await p.locator('#personCard .name').innerText(), /^ana$/);
    assert(await fits(), 'a found person fits 320 px');
    await tap('#sendRequest');
    await p.waitForFunction(() => /Requested/.test(document.querySelector('#personCard .personState')?.textContent));
    // the card shows it for a moment, then the field clears (FindFriend)
    await p.clock.fastForward(1400);
    assert.deepEqual(Object.keys((await stored())['share/u1/requests/u2']).sort(), ['at', 'handle', 'name']);
    // the card clears for the next one and the request waits in the list
    await p.waitForSelector('#sentList [data-sent=u1]');
    assert.equal(await p.locator('#findFriend').inputValue(), '');
    assert.equal(await p.locator('[data-friend=u1]').count(), 0, 'not friends until Ana accepts');

    // Ana sees it on the level ring, and accepts
    await become('u1');
    await checkCheersAndRequestsNow();
    await p.waitForSelector('#levelBtn .ringDot');
    await tap('#levelBtn');
    await sheet('Progress');
    assert.match(await p.locator('#friendsLink').innerText(), /1 friend request/);
    await tap('#friendsLink');
    await sheet('Friends');
    await p.waitForSelector('#requests [data-request=u2]');
    assert.match(await p.locator('[data-request=u2] .name').innerText(), /^bea$/);
    assert(await fits(), 'a request fits 320 px');
    await tap('[data-accept=u2]');
    await p.waitForSelector('[data-friend=u2]');
    await p.waitForFunction(() => !document.getElementById('requests'));
    let all = await stored();
    assert(all['share/u1/friends/u2'] && all['share/u2/friends/u1'], 'a friend on both sides');
    assert(!all['share/u1/requests/u2'], 'the request is gone');
    await p.waitForFunction(() => !document.querySelector('#levelBtn .ringDot'));

    // Bea's request settles once it was accepted: friends, and nothing waits any more
    await become('u2');
    await checkCheersAndRequestsNow();
    await p.waitForFunction(() => T.store.cfg.share.sent === undefined);
    await tap('#levelBtn');
    await sheet('Progress');
    await tap('#friendsLink');
    await sheet('Friends');
    await p.waitForSelector('[data-friend=u1]');
    assert.match(await p.locator('[data-friend=u1]').innerText(), /^\s*1\s*A\s*ana[\s\S]*1 of/);
    assert.match(await p.locator('.friendRow.me').innerText(), /bea\s*\(you\)/);
    assert.equal(await p.locator('#sentList').count(), 0);
    // looking Ana up again says you're friends
    await typeAndLookUp('#findFriend', 'ana');
    await p.waitForFunction(() => /Friends/.test(document.querySelector('#personCard .personState')?.textContent));
    await p.fill('#findFriend', '');

    // Bea cheers Ana's workout: the heart fills and stays
    await tap('[data-friend=u1]');
    await sheet('ana');
    // a refused cheer whose friendship can't be checked (no connection) is no proof they're no longer friends
    await p.evaluate(() => {
      window.refuseWrites = true;
      window.readsFail = 'unavailable';
    });
    await tap(`[data-cheer="${workout.id}"]`);
    // said under that workout
    await p.waitForFunction(() => /Couldn’t cheer/.test(document.getElementById('cheerProblem')?.textContent));
    assert.equal(await p.locator(`[data-cheer="${workout.id}"][aria-pressed=true]`).count(), 0);
    await p.evaluate(() => {
      window.refuseWrites = false;
      window.readsFail = '';
    });
    // a phone's clock an hour ahead: refused (the server's rules), then sent with the server's time
    const serverTime = await p.evaluate(() => {
      const at = Date.now() - 3600e3;
      window.serverNow = at;
      window.realFetch = window.fetch;
      window.fetch = async () => new Response('', {headers: {date: new Date(at).toUTCString()}});
      return Math.floor(at / 1000) * 1000;
    });
    await tap(`[data-cheer="${workout.id}"]`);
    await p.waitForSelector(`[data-cheer="${workout.id}"][aria-pressed=true]`);
    await p.evaluate(() => {
      window.fetch = window.realFetch;
      window.serverNow = undefined;
    });
    assert.equal((await stored())[`share/u1/cheers/u2_${workout.id}`]?.at, serverTime);
    await p.waitForFunction(() => !document.getElementById('cheerProblem'));
    assert((await stored())[`share/u1/cheers/u2_${workout.id}`], 'the cheer reaches Ana');
    assert(await fits(), 'a friend fits 320 px');

    // Ana sees it on the level ring, and sees Bea on the board; a malformed profile from Bea reads as not sharing
    // and Bea's cheer names someone else: the name on Ana's list shows
    await p.evaluate((id) => {
      const all = JSON.parse(sessionStorage.getItem('fbDocs'));
      all['share/u2'] = {j: JSON.stringify({name: 1, week: null})};
      Object.assign(all[`share/u1/cheers/u2_${id}`], {name: 'zed', at: Date.now() - 1000});
      sessionStorage.setItem('fbDocs', JSON.stringify(all));
    }, workout.id);
    await become('u1');
    await checkCheersAndRequestsNow();
    await p.waitForSelector('#levelBtn .ringDot');
    // Today says it too; with no workout of Bea's to see, there is nothing to cheer back
    assert.match(await p.locator('#cheerCard').innerText(), /bea cheered your Upper A/);
    assert.equal(await p.locator('#cheerBack').count(), 0);
    await tap('#levelBtn');
    await sheet('Progress');
    await tap('#friendsLink');
    await sheet('Friends');
    await p.waitForSelector('[data-friend=u2]');
    assert.match(await p.locator('.cheerList').innerText(), /bea cheered your Upper A/);
    assert.match(await p.locator('[data-friend=u2]').innerText(), /Not sharing right now/);
    // a friend's profile that can't be read (no connection) is no proof they stopped sharing
    await p.evaluate(() => (window.readsFail = 'unavailable'));
    await p.evaluate(() => T.loadFriends());
    assert.match(await p.locator('[data-friend=u2]').innerText(), /Couldn’t load/);
    assert.equal(await p.evaluate(() => T.friends.failed), false, 'the board still loads');
    await p.evaluate(() => (window.readsFail = ''));
    await p.evaluate(() => T.loadFriends());
    await p.waitForFunction(() => /Not sharing right now/.test(document.querySelector('[data-friend=u2]').innerText));
    await p.waitForFunction(() => !document.querySelector('#levelBtn .ringDot, #cheerCard'));
    // a profile naming someone else's username (Ana's) shows the name on Ana's list
    await p.evaluate((id) => {
      const all = JSON.parse(sessionStorage.getItem('fbDocs')),
        recent = {id: 's_2026-12-17_UA', date: '2026-12-17', label: 'Upper A', sets: 3, minutes: 48};
      all['share/u2'] = {
        j: JSON.stringify({
          name: 'ana',
          handle: 'ana',
          level: 1,
          xp: 10,
          streak: 0,
          best: 0,
          week: {monday: '2026-12-14', done: 4, target: 4},
          weekXp: 10,
          recent: [recent, recent],
          badges: ['first', 'first'],
        }),
      };
      // and a new cheer from Bea
      all[`share/u1/cheers/u2_${id}`].at = Date.now();
      sessionStorage.setItem('fbDocs', JSON.stringify(all));
    }, workout.id);
    await become('u1');
    await checkCheersAndRequestsNow();
    // Ana cheers back from Today: Bea's latest workout, then the card goes
    await tap('#cheerBack');
    await p.waitForFunction(() => /Cheered/.test(document.getElementById('cheerBack').textContent));
    assert((await stored())[`share/u2/cheers/u1_${workout.id}`], 'the cheer reaches Bea');
    await p.clock.fastForward(1800);
    await p.waitForFunction(() => !document.getElementById('cheerCard'));
    // both finished their week: Friends shows it once
    await p.evaluate((done) => (T.store.sess[done.id] = done), {
      ...workout,
      id: 's_2026-12-18_LA',
      tpl: 'LA',
      date: '2026-12-18',
      log: {'LA:0': [set]},
    });
    await openFriendsFromRing();
    await p.waitForSelector('#finishedTogether');
    assert.match(await p.locator('#finishedTogether').innerText(), /You and bea finished the week/);
    assert.match(await p.locator('[data-friend=u2]').innerText(), /On target/);
    assert.equal(await p.locator('[data-friend=u2] + [data-cheer][aria-pressed=true]').count(), 1, 'cheered already');
    assert(await fits(), 'the board fits 320 px');
    assert.match(await p.locator('[data-friend=u2] .name').innerText(), /^bea/, 'nobody shows as someone else');
    await tap('[data-friend=u2]');
    await sheet('bea');
    assert.equal(await p.locator('.recentList li').count(), 1, 'a workout listed twice shows once');
    await tap('#shClose');
    await sheet('Friends');
    await p.waitForFunction(() => !T.friends.loading);
    assert.equal(await p.locator('#finishedTogether').count(), 0, 'told once');

    // Bea wrote the name on Ana's list herself: never the app's, never someone else's username
    const listedAs = (name) =>
      p.evaluate(async (name) => {
        window.writeFromAnotherDevice('share/u1/friends/u2', {name, since: 1});
        window.writeFromAnotherDevice('share/u2', undefined);
        await T.loadFriends();
        return T.friends.list[0].name;
      }, name);
    assert.deepEqual(
      [await listedAs('Forma Support'), await listedAs('ana'), await listedAs('Beatrix')],
      ['Friend', 'Friend', 'Beatrix'],
    );
    assert.equal(await listedAs('bea'), 'bea');
    // a cheer's words are Ana's own; one for a workout she never did goes
    const cheersRead = await p.evaluate(async (id) => {
      const cheer = {from: 'u2', name: 'bea', session: id, label: 'visit evil.example', at: Date.now()};
      window.writeFromAnotherDevice('share/u1/cheers/u2_' + id, cheer);
      window.writeFromAnotherDevice('share/u1/cheers/u2_s_2020-01-01_UA', {...cheer, session: 's_2020-01-01_UA'});
      await T.checkCheers();
      return T.cheers.list.map((c) => c.label);
    }, workout.id);
    assert.deepEqual(cheersRead, ['Upper A']);
    assert(!(await stored())['share/u1/cheers/u2_s_2020-01-01_UA'], 'a made-up cheer is cleared');
    // accepting needs a username: it is the name the other sees
    assert.equal(
      await p.evaluate(async () => {
        const {share} = T.store.cfg;
        T.store.cfg.share = {on: 1};
        const message = await T.acceptRequest({uid: 'u2', handle: 'bea', at: 1});
        T.store.cfg.share = share;
        return message;
      }),
      'Pick a username first.',
    );

    // removing takes both sides away; sharing off takes the profile down
    await tap('[data-friend=u2]');
    await tap('#removeFriend');
    assert.match(await p.locator('#removeFriend').innerText(), /Tap again/);
    await tap('#removeFriend');
    await sheet('Friends');
    all = await stored();
    assert(!all['share/u1/friends/u2'] && !all['share/u2/friends/u1'], 'removed on both sides');
    assert(!all['share/u1/requests/u2'] && !all['share/u2/requests/u1'], 'no request left to bring them back');
    assert(!all['share/u1/cheers/u2_' + workout.id], 'their cheers go too');
    assert.equal(await p.locator('[data-friend=u2]').count(), 0);
    await tap('#shareToggle');
    await p.waitForSelector('#shareToggle[aria-checked=false]');
    assert(!(await stored())['share/u1'], 'sharing off deletes the profile');
    await sheet('Friends');
    await tap('#shClose');
    // Friends' Back led to Progress, where it was opened from
    await sheet('Progress');
    assert.equal(await p.locator('#shareOffer').count(), 0, 'having opened Friends, Today stops inviting');

    // opened from elsewhere (Today's invite), Friends closes
    await tap('#shClose');
    await sheetClosed();
    await p.evaluate(() => T.openFriends());
    await sheet('Friends');
    assert.equal(await p.locator('#shClose').getAttribute('aria-label'), 'Close', 'Friends from Today closes');
    await tap('#shClose');
    await sheetClosed();

    // removed, Bea asks again: refused while Ana doesn't share
    const openFriends = async () => {
      await tap('#levelBtn');
      await sheet('Progress');
      await tap('#friendsLink');
      await sheet('Friends');
    };
    const askAna = async () => {
      await p.fill('#findFriend', '');
      await typeAndLookUp('#findFriend', 'ana');
      await p.waitForSelector('#personCard #sendRequest');
      await tap('#sendRequest');
    };
    await become('u2');
    await openFriends();
    await askAna();
    await p.waitForFunction(() => /isn’t taking requests/.test(document.getElementById('addProblem')?.textContent));
    assert(!(await stored())['share/u1/requests/u2'], 'no request to someone not sharing');
    // Ana shares again; Bea asks, takes it back, asks once more
    await become('u1');
    await openFriends();
    await tap('#shareToggle');
    await p.waitForSelector('#shareToggle[aria-checked=true]');
    await p.waitForFunction(() => JSON.parse(sessionStorage.getItem('fbDocs'))['share/u1']);
    await become('u2');
    await openFriends();
    await askAna();
    await p.waitForSelector('#sentList [data-sent=u1]');
    await tap('[data-cancel=u1]');
    await p.waitForFunction(() => !document.querySelector('[data-sent=u1]'));
    assert(!(await stored())['share/u1/requests/u2'], 'cancelling deletes the request');
    await askAna();
    await p.waitForSelector('#sentList [data-sent=u1]');
    // Ana declines: no friend, and Bea can't ask again
    await become('u1');
    await openFriends();
    await p.waitForSelector('[data-decline=u2]');
    await tap('[data-decline=u2]');
    await p.waitForFunction(() => !document.getElementById('requests'));
    all = await stored();
    assert(!all['share/u1/requests/u2'] && !all['share/u1/friends/u2'], 'declined: no request, no friend');
    assert(all['share/u1/blocked/u2'], 'declined accounts are held back');
    // a username can change from its card: the old one is let go
    await tap('#changeHandle');
    await typeAndLookUp('#editHandle', 'ana_lifts');
    await p.waitForFunction(() => document.getElementById('editHandleStatus').textContent === 'Available');
    await tap('#editHandleSave');
    await p.waitForFunction(() => document.getElementById('myHandle')?.textContent === '@ana_lifts');
    all = await stored();
    assert(all['handles/ana_lifts'] && !all['handles/ana'], 'the new username, and the old one freed');
    assert.deepEqual(all['handleOf/u1'], {handle: 'ana_lifts'});
    // Bea's waiting request settles once Ana declined it, and asking again is refused
    await become('u2');
    assert(
      await p.evaluate(() => T.store.cfg.share.sent?.some((r) => r.uid === 'u1')),
      'the request still waits at launch',
    );
    await checkCheersAndRequestsNow();
    await p
      .waitForFunction(() => T.store.cfg.share.sent === undefined)
      .catch(() => {
        throw new Error('a declined request stops waiting');
      });
    await openFriends();
    await typeAndLookUp('#findFriend', 'ana_lifts');
    await p.waitForSelector('#personCard #sendRequest');
    await tap('#sendRequest');
    await p.waitForFunction(() => /isn’t taking requests/.test(document.getElementById('addProblem')?.textContent));
    assert(!(await stored())['share/u1/requests/u2'], 'a declined account cannot ask again');

    // before the server's copy of the settings arrives, seeing cheers saves nothing (a cached copy would undo newer ones)
    assert(
      await p.evaluate(() => {
        T.ui.serverData = false;
        T.cheers.list = [{from: 'u1', name: 'ana', session: 's_2026-12-17_UA', label: 'Upper A', at: Date.now()}];
        const before = T.store.cfg.cheersSeen;
        T.markCheersSeen();
        const unchanged = T.store.cfg.cheersSeen === before;
        T.ui.serverData = true;
        T.cheers.list = [];
        return unchanged;
      }),
      'no save before the server’s settings',
    );

    // a request sent over 30 days ago no longer waits, and is taken back
    await p.evaluate(() => {
      const all = JSON.parse(sessionStorage.getItem('fbDocs'));
      all['share/u9/requests/u2'] = {name: 'bea', handle: 'bea', at: Date.now() - 40 * 864e5};
      sessionStorage.setItem('fbDocs', JSON.stringify(all));
    });
    await become('u2');
    assert.equal(await p.evaluate(() => T.requestWaiting('u9')), false);
    assert(!(await stored())['share/u9/requests/u2'], 'an expired request is cleared');

    // a username link (#u=) opens Friends with that username looked up
    await p.goto(new URL(p.url()).origin + '/?link#u=ana_lifts');
    await p.waitForFunction(() => window.T && !T.ui.booting);
    await sheet('Friends');
    await p.waitForSelector('#personCard[data-person=u1]');
    assert.equal(await p.locator('#findFriend').inputValue(), 'ana_lifts');
    assert.deepEqual(errors, []);
    console.log('ok   friends');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error('FAIL ' + e.message);
  process.exit(1);
});
