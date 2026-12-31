// A stand-in for Google's script, with only what plugins/maps-backend/assets/frame.js uses. It
// shows the markers below each other, as there is no map.
(() => {
  class Marker extends HTMLElement {
    constructor({ map, position, title }) {
      super();
      this.position = position;
      this.title = title;
      this.setAttribute('role', 'button');
      this.style.display = 'block';
      this.addEventListener('click', () =>
        this.dispatchEvent(new Event('gmp-click')),
      );
      map.element.append(this);
    }

    set map(map) {
      if (!map) {
        this.remove();
      }
    }
  }
  customElements.define('fake-marker', Marker);

  class Pin extends HTMLElement {
    constructor() {
      super();
      this.textContent = 'Pin';
    }
  }
  customElements.define('fake-pin', Pin);

  class FakeMap {
    constructor(element) {
      this.element = element;
      this.setZoom(2);
    }
    getZoom() {
      return this.zoom;
    }
    setZoom(zoom) {
      this.zoom = zoom;
      this.element.dataset.zoom = zoom;
    }
    setOptions() {}
    panTo() {}
    fitBounds() {}
  }

  window.google = {
    maps: {
      importLibrary: async () => {},
      Map: FakeMap,
      LatLngBounds: class {
        extend() {}
      },
      event: {
        addListenerOnce: (_map, _name, listener) => setTimeout(listener),
      },
      marker: { AdvancedMarkerElement: Marker, PinElement: Pin },
    },
  };
  window.onMapsLoaded();
})();
