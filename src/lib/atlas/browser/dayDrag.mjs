// Preview a move using transforms. Leave the form controls in place and replan
// the poster only on release. Rejected files keep their slots, as in dayList.
export function enableDayDrag(list, moveTo) {
  let cancel;
  list.addEventListener('pointerdown', event => {
    if (cancel || !event.isPrimary || event.button !== 0) return;
    const row = event.target.closest('li[data-day-id]');
    if (!row || event.target.closest('button, select, input, label')) return;
    // The rest of the row stays scrollable on touchscreens.
    if (event.pointerType !== 'mouse' && !event.target.closest('.day-grip')) return;

    const { pointerId, clientY: startY } = event;
    const origin = list.getBoundingClientRect().top - list.scrollTop;
    const slots = Array.from(list.children, li => {
      const { top, height } = li.getBoundingClientRect();
      return { li, id: Number(li.dataset.dayId), top: top - origin, height, middle: top - origin + height / 2 };
    });
    const days = slots.filter(slot => slot.id);
    const from = days.findIndex(d => d.li === row);
    const moving = days[from];
    const height = list.clientHeight, maxScroll = list.scrollHeight - height;
    const grab = startY - origin - moving.top;
    const listeners = new AbortController();
    const options = { signal: listeners.signal };
    let y = startY, to = from, active = false, frame;

    function showGap(index) {
      const order = days.slice();
      order.splice(index, 0, ...order.splice(from, 1));
      let top = 0, next = 0;
      for (const slot of slots) {
        const item = slot.id ? order[next++] : slot;
        if (item !== moving) item.li.style.transform = `translateY(${top - item.top}px)`;
        top += item.height;
      }
    }

    function position() {
      const local = y - list.getBoundingClientRect().top;
      // Beyond the edge, scroll towards hidden days instead of jumping directly to one.
      const point = list.scrollTop + Math.max(0, Math.min(local, height));
      const top = Math.max(list.scrollTop, Math.min(point - grab, list.scrollTop + height - moving.height));
      row.style.transform = `translateY(${top - moving.top}px)`;
      // Hit-test the original centres, not the animated positions.
      let index = from;
      while (index > 0 && point <= days[index - 1].middle) index--;
      while (index < days.length - 1 && point >= days[index + 1].middle) index++;
      if (index !== to) { to = index; showGap(to); }
      return local;
    }

    function scrollAtEdge() {
      const local = position(), before = list.scrollTop;
      const edge = 32;
      const distance = Math.min(0, local - edge) + Math.max(0, local - height + edge);
      const step = Math.sign(distance) * Math.min(10, Math.ceil(Math.abs(distance) / 4));
      if (step) list.scrollTop = Math.max(0, Math.min(maxScroll, before + step));
      if (list.scrollTop !== before) frame = requestAnimationFrame(scrollAtEdge);
    }

    cancel = () => {
      listeners.abort();
      cancelAnimationFrame(frame);
      if (list.hasPointerCapture(pointerId)) list.releasePointerCapture(pointerId);
      list.classList.remove('sorting');
      row.classList.remove('dragging');
      for (const { li } of slots) li.style.removeProperty('transform');
      cancel = null;
    };
    list.setPointerCapture(pointerId);
    list.addEventListener('pointermove', e => {
      if (e.pointerId !== pointerId) return;
      y = e.clientY;
      if (!active) {
        if (Math.abs(y - startY) < 4) return;
        active = true;
        list.classList.add('sorting');
        row.classList.add('dragging');
      }
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(scrollAtEdge);
    }, options);
    list.addEventListener('pointerup', e => {
      if (e.pointerId !== pointerId) return;
      y = e.clientY;
      if (active) position();
      cancel();
      if (to === from) return;
      moveTo(moving.id, days[to].id);
      // A multi-line row can land partly outside the list after its neighbours shift.
      const bottom = row.offsetTop + row.offsetHeight;
      if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
      else if (bottom > list.scrollTop + height) list.scrollTop = bottom - height;
    }, options);
    for (const type of ['pointercancel', 'lostpointercapture']) {
      list.addEventListener(type, e => { if (e.pointerId === pointerId) cancel(); }, options);
    }
    window.addEventListener('keydown', e => { if (e.key === 'Escape') cancel(); }, options);
    window.addEventListener('blur', cancel, options);
    window.addEventListener('resize', cancel, options);
  });
  return () => cancel?.();
}
