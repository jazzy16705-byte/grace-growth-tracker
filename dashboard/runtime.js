// A small stand in for the hosted dashboard, so the page also runs from a plain file.
// The hosted version filled these three datasets with live queries on the views in db/01_tracker.sql.
const dash = (() => {
  const data = {...window.sampleData}, draws = {};
  return {
    colors: ['#3d6d8f'],
    data: (id) => id in data ? {status: 'ok', data: data[id]} : {status: 'waiting'},
    calc: (id, o) => { data[id] = o.fn(...o.inputs.map((k) => data[k])); },
    draw: (name, fn) => {
      if (fn) draws[name] = fn;
      document.querySelectorAll(`[data-draw="${name}"]`).forEach((el) => draws[name](el));
    },
  };
})();
