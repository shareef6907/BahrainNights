#!/usr/bin/env python3
"""
THE TRANSITION ENGINE TESTS.

Every rule in the brief gets a test, and each test names the rule it is
testing. The point is that the FAILURE MODES have guards:

    Wrong beatgrid          -> the beatgrid gate
    Audio dropout mid-set   -> the cached-playback architecture
    Two kicks at once       -> the bass-swap EQ curve, crossing at 16
    Over-stretched audio    -> the 6% hard limit, enforced in code
    Energy ramp inaudible   -> -14 LUFS, the 6 dB cap, the limiter
    Export silently malformed-> the rekordbox screenshot
    Scope creep             -> the fixed public surface

The ones this module can prove are the stretch limit, the bass swap,
the energy curve and the selection rules.

Run: python3 scripts/dj/test_transition.py
"""
import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _HERE)

from engine.transition import (  # noqa: E402
    BLEND_BEATS,
    BASS_CROSSOVER_BEAT,
    ECHO_OUT_BEATS,
    MAX_STRETCH_PERCENT,
    TEMPO_FREE_PERCENT,
    TrackInfo,
    build_transition,
    camelot_distance,
    energy_dips,
    harmonic_score,
    plan_night,
    relative_major_minor,
    score_track,
    select_next,
    tempo_distance_percent,
)

FAILURES = []
CHECKS = 0


def check(label, condition, detail=''):
    global CHECKS
    CHECKS += 1
    status = 'PASS' if condition else 'FAIL'
    if not condition:
        FAILURES.append(label)
    print('  [%s] %s%s' % (status, label, ('  -- ' + detail) if detail else ''))


def track(tid, bpm, camelot, **kwargs):
    return TrackInfo(
        id=tid,
        title=kwargs.pop('title', tid),
        bpm=bpm,
        camelot=camelot,
        energy=kwargs.pop('energy', [0.5] * 32),
        duration_s=kwargs.pop('duration_s', 300.0),
        first_downbeat_ms=kwargs.pop('first_downbeat_ms', 0),
        artist=kwargs.pop('artist', 'artist-%s' % tid),
        **kwargs
    )


def main() -> None:
    print('=== THE TRANSITION ENGINE TESTS ===')
    print('')

    # -------------------------------------------------------------------
    print('--- THE 6% STRETCH LIMIT (over-stretched audio) ---')
    # -------------------------------------------------------------------
    outgoing = track('out', 124.0, '8A')

    at_limit = track('at-limit', 124.0 * (1 - MAX_STRETCH_PERCENT / 100), '8A')
    over_limit = track('over', 124.0 * (1 - (MAX_STRETCH_PERCENT + 0.5) / 100), '8A')

    d_at = tempo_distance_percent(outgoing.bpm, at_limit.bpm)
    d_over = tempo_distance_percent(outgoing.bpm, over_limit.bpm)

    check(
        'the distance at exactly 6%% is 6%% (%.4f)' % d_at,
        abs(d_at - MAX_STRETCH_PERCENT) < 0.01,
    )
    check(
        'the distance over 6%% is over 6%% (%.4f)' % d_over,
        d_over > MAX_STRETCH_PERCENT,
    )

    plan_over = build_transition(outgoing, over_limit)
    check(
        'build_transition REFUSES a track over the limit',
        plan_over is None,
        'the plan is None, so the planner must pick a different track',
    )

    plan_at = build_transition(outgoing, at_limit)
    check(
        'build_transition ACCEPTS a track at exactly the limit',
        plan_at is not None,
    )

    scored_over = score_track(outgoing, over_limit, 0.5, [], [], 0.0)
    check(
        'score_track disqualifies the over-limit track',
        scored_over.disqualified is not None,
        scored_over.disqualified or '',
    )

    # A track that would need more than the limit never reaches the
    # scoring stage with a score.
    check(
        'a disqualified track scores 0',
        scored_over.score == 0.0,
    )

    # -------------------------------------------------------------------
    print('')
    print('--- THE BASS SWAP (two kicks at once) ---')
    # -------------------------------------------------------------------
    incoming = track('in', 124.0, '8A', energy=[0.3] * 4 + [0.9] * 28)
    plan = build_transition(outgoing, incoming, style='blend')

    check('the blend plan was built', plan is not None)
    if plan is not None:
        check(
            'the blend is %d beats' % BLEND_BEATS,
            plan.length_beats == BLEND_BEATS,
        )
        check(
            'the outgoing deck stops on beat %d' % (BLEND_BEATS + 1),
            plan.stop_at_beat == BLEND_BEATS + 1,
        )

        # The outgoing low shelf must fall to silence and the incoming
        # must rise, and they must CROSS at beat 16.
        # The SWAP ramp is the one that starts at beat 9 (index 8). The
        # incoming deck has a second low_shelf ramp in the beats 25-32
        # section, so the ramp must be selected by its beat window, not
        # by being the last one found.
        out_ramp = None
        in_ramp = None
        for ramp in plan.ramps:
            if ramp['param'] != 'low_shelf_db':
                continue
            if ramp.get('start_beat') != 8:
                continue
            if ramp['target'] == 'outgoing':
                out_ramp = ramp
            elif ramp['target'] == 'incoming':
                in_ramp = ramp

        check('the outgoing low shelf ramp exists', out_ramp is not None)
        check('the incoming low shelf ramp exists', in_ramp is not None)

        if out_ramp and in_ramp:
            check(
                'the outgoing low shelf falls to silence (-60 dB)',
                out_ramp['to_db'] <= -60.0,
                'to_db=%.1f' % out_ramp['to_db'],
            )
            check(
                'the incoming low shelf rises to 0 dB',
                abs(in_ramp['to_db']) < 0.001,
                'to_db=%.1f' % in_ramp['to_db'],
            )
            check(
                'the bass swap CROSSES at beat %d' % BASS_CROSSOVER_BEAT,
                abs(out_ramp.get('crosses_at_beat', -1) - BASS_CROSSOVER_BEAT) < 0.5
                and abs(in_ramp.get('crosses_at_beat', -1) - BASS_CROSSOVER_BEAT) < 0.5,
                'the curves cross at beat %.2f'
                % out_ramp.get('crosses_at_beat', -1),
            )
            check(
                'both bass ramps start at beat 9',
                out_ramp['start_beat'] == 8 and in_ramp['start_beat'] == 8,
                'outgoing %d, incoming %d'
                % (out_ramp['start_beat'], in_ramp['start_beat']),
            )
            check(
                'both bass ramps reach the crossover at beat 16',
                out_ramp['end_beat'] == BASS_CROSSOVER_BEAT
                and in_ramp['end_beat'] == BASS_CROSSOVER_BEAT,
                'outgoing %d, incoming %d'
                % (out_ramp['end_beat'], in_ramp['end_beat']),
            )
            check(
                'the low shelf corner is 200 Hz',
                out_ramp.get('corner_hz') == 200
                and in_ramp.get('corner_hz') == 200,
                '%s / %s' % (out_ramp.get('corner_hz'), in_ramp.get('corner_hz')),
            )

        # The first eight beats: the incoming deck comes in at -6 dB.
        incoming_gain = [
            r for r in plan.ramps
            if r['target'] == 'incoming' and r['param'] == 'gain'
            and r['start_beat'] == 0
        ]
        check(
            'the incoming deck comes in over beats 1-8',
            bool(incoming_gain)
            and incoming_gain[0]['end_beat'] == 8
            and abs(incoming_gain[0]['to_db'] + 6.0) < 0.001,
            'to_db=%.1f' % (incoming_gain[0]['to_db'] if incoming_gain else 0),
        )

    # -------------------------------------------------------------------
    print('')
    print('--- THE HARMONIC RULES (key distance) ---')
    # -------------------------------------------------------------------
    s, bad = harmonic_score('8A', '8A')
    check('the same key is free', s == 1.0 and not bad)

    s, bad = harmonic_score('8A', '9A')
    check('one step on the wheel is free', s == 1.0 and not bad)

    s, bad = harmonic_score('8A', '10A')
    check('two steps is penalised, not disqualified', s == 0.5 and not bad)

    s, bad = harmonic_score('8A', '11A')
    check('three steps is DISQUALIFIED', bad)

    # The relative major/minor is free even though it is 3 steps away.
    partner = relative_major_minor('8A')
    s, bad = harmonic_score('8A', partner)
    check(
        'the relative major/minor is free (8A -> %s)' % partner,
        s == 1.0 and not bad,
    )

    check(
        'the Camelot wheel is a circle (12B and 1B are adjacent)',
        camelot_distance('12B', '1B') == 1,
    )

    # -------------------------------------------------------------------
    print('')
    print('--- THE SELECTION RULES ---')
    # -------------------------------------------------------------------
    library = [
        track('close', 125.0, '8A', energy=[0.55] * 32),
        # 131.0 against 124.0 is 5.6% away - over the 3% free window but
        # inside the 6% limit, so it is PENALISED, not disqualified.
        track('same-key-far-tempo', 131.0, '8A', energy=[0.55] * 32),
        # 133.0 against 124.0 is 7.3% away - over the hard limit.
        track('over-limit-tempo', 133.0, '8A', energy=[0.55] * 32),
        track('far-key', 124.0, '2A', energy=[0.55] * 32),
        track('already-played', 124.0, '8A', energy=[0.55] * 32),
    ]

    result = select_next(
        library,
        outgoing,
        target_energy=0.5,
        played_ids=['already-played'],
        recent_artists=[],
        now_minutes=0.0,
    )

    check(
        'the played track is disqualified',
        any(
            d.track.id == 'already-played' and d.disqualified
            for d in result.disqualified
        ),
    )
    check(
        'the over-limit tempo track is disqualified',
        any(
            d.track.id == 'over-limit-tempo'
            and d.disqualified
            and 'tempo' in (d.disqualified or '')
            for d in result.disqualified
        ),
        '; '.join(
            '%s: %s' % (d.track.id, d.disqualified) for d in result.disqualified
        ),
    )
    check(
        'a track INSIDE the limit is penalised, not disqualified',
        any(
            r.track.id == 'same-key-far-tempo' and r.disqualified is None
            for r in result.ranked
        ),
    )
    check(
        'the far-key track is disqualified',
        any(
            d.track.id == 'far-key' and d.disqualified
            for d in result.disqualified
        ),
    )
    check(
        'the closest track is chosen',
        result.chosen is not None and result.chosen.track.id == 'close',
        'chosen %s' % (result.chosen.track.id if result.chosen else 'none'),
    )

    # A guest request overrides the score entirely.
    #
    # The fixture is inside the disqualifiers - same tempo as the
    # outgoing track - but its key and energy are both terrible, and
    # the library contains a much better-scoring track. If the request
    # is still chosen, the override works.
    requested = track('requested', 124.0, '8B', energy=[0.9] * 32)
    result = select_next(
        library,
        outgoing,
        target_energy=0.5,
        played_ids=[],
        recent_artists=[],
        now_minutes=0.0,
        requests=[requested],
    )
    check(
        'a guest request overrides the score entirely',
        result.chosen is not None and result.chosen.track.id == 'requested',
        'chosen %s' % (result.chosen.track.id if result.chosen else 'none'),
    )

    # A request that fails the tempo disqualifier is HELD, not dropped.
    too_far = track('request-too-far', 140.0, '8A')
    result = select_next(
        library,
        outgoing,
        target_energy=0.5,
        played_ids=[],
        recent_artists=[],
        now_minutes=0.0,
        requests=[too_far],
    )
    check(
        'a request over the tempo limit is HELD, not dropped',
        result.chosen is None and result.held_request is not None,
        'held: %s (%s)'
        % (result.held_request.id if result.held_request else 'none',
           result.held_reason or ''),
    )

    # The same artist within 45 minutes is penalised.
    same_artist = track('same-artist', 124.0, '8A', artist='Artist A')
    other = track('other-artist', 124.0, '8A', artist='Artist B')
    result = select_next(
        [same_artist, other],
        outgoing,
        target_energy=0.5,
        played_ids=[],
        recent_artists=[('Artist A', 10.0)],
        now_minutes=20.0,
    )
    check(
        'the same artist within 45 minutes is penalised',
        result.chosen is not None and result.chosen.track.id == 'other-artist',
        'chosen %s' % (result.chosen.track.id if result.chosen else 'none'),
    )

    # -------------------------------------------------------------------
    print('')
    print('--- THE ENERGY CURVE ---')
    # -------------------------------------------------------------------
    night = plan_night(240.0)

    check(
        'the night has four phases',
        len(night.phase_starts) == 4,
    )
    check(
        'the warm-up is the first 25%% (ends at %.1f min)'
        % (night.phase_starts[1][0]),
        abs(night.phase_starts[1][0] - 60.0) < 0.01,
    )
    check(
        'the release is the last 15%% (starts at %.1f min)'
        % night.phase_starts[3][0],
        abs(night.phase_starts[3][0] - 204.0) < 0.01,
    )

    check(
        'the warm-up starts at energy 0.20',
        abs(night.energy_at(0.0) - 0.20) < 0.001,
        '%.3f' % night.energy_at(0.0),
    )
    check(
        'the peak reaches energy 1.00',
        night.energy_at(204.0) > 0.95,
        '%.3f' % night.energy_at(204.0),
    )
    check(
        'the night COMES DOWN at the end',
        night.energy_at(240.0) < night.energy_at(204.0),
        'end %.3f vs peak %.3f'
        % (night.energy_at(240.0), night.energy_at(204.0)),
    )

    # The gain offsets and their total movement.
    gains = [phase.gain_db for _, phase in night.phase_starts]
    check(
        'the gain offsets are the brief\'s (-6, -4, -1, -3)',
        gains == [-6.0, -4.0, -1.0, -3.0],
        str(gains),
    )
    check(
        'the total gain movement is capped at 6 dB',
        max(gains) - min(gains) <= 6.0,
        '%.1f dB' % (max(gains) - min(gains)),
    )

    # The BPM ranges.
    check(
        'the warm-up BPM range is 118-122',
        night.bpm_range_at(0.0) == (118, 122),
        str(night.bpm_range_at(0.0)),
    )
    check(
        'the peak BPM range is 124-128 (just before the release)',
        night.bpm_range_at(203.0) == (124, 128),
        str(night.bpm_range_at(203.0)),
    )
    check(
        'the release BPM range is 120-124',
        night.bpm_range_at(220.0) == (120, 124),
        str(night.bpm_range_at(220.0)),
    )

    # The breathers.
    dips = energy_dips(240.0, every_min=40.0)
    check(
        'the energy dips every ~40 minutes (%d dips in 4 hours)' % len(dips),
        len(dips) >= 4 and all(d % 40 == 0 for d in dips),
        str(dips),
    )

    # -------------------------------------------------------------------
    print('')
    print('--- THE TRANSITION STYLES (a machine set is recognisable) ---')
    # -------------------------------------------------------------------
    plain = track('plain', 124.0, '8A', energy=[0.4] * 32)
    # A drop: the first bar is a strong loud entrance against the
    # track's own baseline, and the bars after it settle back. The
    # energy profile is per BAR, so a drop reads as a high first bar.
    drop = track('drop', 124.0, '8A', energy=[1.0] + [0.35] * 31)
    # A track with a quiet first bar, for the contrast.
    no_drop = track('nodrop', 124.0, '8A', energy=[0.35] * 32)
    far_harmonic = track('farh', 124.0, '2A', energy=[0.4] * 32)

    p_plain = build_transition(outgoing, plain)
    p_drop = build_transition(outgoing, drop)
    p_far = build_transition(outgoing, far_harmonic)

    check(
        'the default style is a blend',
        p_plain is not None and p_plain.style == 'blend',
        p_plain.style if p_plain else 'no plan',
    )
    check(
        'a strong opening drop chooses cut_on_drop',
        p_drop is not None and p_drop.style == 'cut_on_drop',
        p_drop.style if p_drop else 'no plan',
    )
    check(
        'a distant key chooses echo_out',
        p_far is not None and p_far.style == 'echo_out',
        p_far.style if p_far else 'no plan',
    )
    assert p_plain is not None and p_drop is not None and p_far is not None
    check(
        'echo_out is %d beats' % ECHO_OUT_BEATS,
        p_far is not None and p_far.length_beats == ECHO_OUT_BEATS,
    )

    styles = {p_plain.style, p_drop.style, p_far.style}
    check(
        'more than one style is available, so a set is not uniform',
        len(styles) > 1,
        str(sorted(styles)),
    )

    # -------------------------------------------------------------------
    print('')
    print('=== THE COUNTS ===')
    print('  checks run   :', CHECKS)
    print('  passed       :', CHECKS - len(FAILURES))
    print('  failed       :', len(FAILURES))
    print('')

    if FAILURES:
        print('=== THE FAILURES ===')
        for failure in FAILURES:
            print('  -', failure)
        print('')
        print('RESULT: FAILED')
        raise SystemExit(1)

    print('RESULT: PASSED')


if __name__ == '__main__':
    main()
