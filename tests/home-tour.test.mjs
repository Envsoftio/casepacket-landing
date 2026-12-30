import assert from 'node:assert/strict'
import test from 'node:test'
import { revealPosition, tourProgress } from '../app/utils/landing/tour.ts'
import { tabDestination } from '../app/utils/tabNavigation.ts'

test('the page can enter, reverse and leave the eight scroll intervals', () => {
  const positions = [-1, 0, 0.99, 1, 2, 3, 4, 5, 6, 7, 8, 3.9, 2.1, 1.8, 0.1]
  assert.deepEqual(
    positions.map((position) => tourProgress(position, 8).index),
    [0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 7, 3, 2, 1, 0],
  )
  assert.equal(tourProgress(8, 8).fill, 1)
  assert.equal(tourProgress(2, 8).fill, 0.18)
})

test('the practice tour advances and reverses independently across three panels', () => {
  const positions = [-1, 0.99, 1, 1.99, 2, 3, 5, 2.1, 1.5, 0.5]
  assert.deepEqual(
    positions.map((position) => tourProgress(position, 3).index),
    [0, 0, 1, 1, 2, 2, 2, 2, 1, 0],
  )
  assert.equal(tourProgress(3, 3).fill, 1)
  assert.equal(tourProgress(2, 3).fill, 0.18)
})

test('keyboard focus can reveal the full preview without entering another tab', () => {
  for (let index = 0; index < 8; index++) {
    assert.equal(tourProgress(index + 0.12, 8).revealed, 0)
    assert.equal(tourProgress(index + 0.84, 8).revealed, 1)
    for (const portion of [-1, 0, 0.2, 0.55, 1, 2]) {
      const result = tourProgress(revealPosition(index, portion), 8)
      assert.equal(result.index, index)
      assert(Math.abs(result.revealed - Math.max(0, Math.min(portion, 1))) < 1e-8)
    }
  }
})

test('both tablists wrap horizontally and preserve native navigation shortcuts', () => {
  for (const count of [3, 8]) {
    let prevented = 0
    const event = (key) => ({ key, preventDefault: () => prevented++ })
    assert.equal(tabDestination(event('ArrowLeft'), 0, count), count - 1)
    assert.equal(tabDestination(event('ArrowRight'), count - 1, count), 0)
    assert.equal(tabDestination(event('End'), 1, count), count - 1)
    assert.equal(tabDestination(event('Home'), 1, count), 0)
    assert.equal(tabDestination(event('Tab'), 1, count), undefined)
    assert.equal(tabDestination(event('ArrowDown'), 1, count), undefined)
    assert.equal(tabDestination({ ...event('ArrowLeft'), altKey: true }, 1, count), undefined)
    assert.equal(prevented, 4)
  }
})
