const config = require('../../config/runtime');
const { placeFields } = require('../../domain/conditions');
const { requestJson } = require('../../services/http');

const initialPlaceSearch = {
  searchField: '', placeKeyword: '', placeMatches: [], searchingPlaces: false, placeSearchMessage: '',
};

const placeSearchActions = {
  openPlaceSearch(event) {
    const { field } = event.currentTarget.dataset;
    if (!['origin', 'destination'].includes(field) || this.data.opening || this.data.parsing) return;
    this.placeSearchOperation = null;
    this.setData({ ...initialPlaceSearch, sheet: 'place-search', searchField: field, typing: false });
  },

  changePlaceKeyword(event) {
    this.placeSearchOperation = null;
    this.setData({ placeKeyword: event.detail.value, placeMatches: [], searchingPlaces: false, placeSearchMessage: '' });
  },

  async searchPlaces() {
    if (this.data.sheet !== 'place-search' || this.data.searchingPlaces) return;
    const term = this.data.placeKeyword.trim();
    if (term.length < 2) {
      this.setData({ placeSearchMessage: '请输入至少两个字。' });
      return;
    }
    const operation = {};
    this.placeSearchOperation = operation;
    this.setData({ searchingPlaces: true, placeMatches: [], placeSearchMessage: '' });
    try {
      const { places } = await requestJson(wx, config, '/api/v1/journey-places?q=' + encodeURIComponent(term));
      if (operation !== this.placeSearchOperation) return;
      this.setData({ placeMatches: places, placeSearchMessage: places.length ? '' : '未找到地点，请换个名称或补充区名。' });
    } catch (error) {
      if (operation === this.placeSearchOperation) this.setData({ placeSearchMessage: error.message });
    } finally {
      if (operation === this.placeSearchOperation) {
        this.placeSearchOperation = null;
        this.setData({ searchingPlaces: false });
      }
    }
  },

  pickSearchResult(event) {
    const place = this.data.placeMatches[Number(event.currentTarget.dataset.index)];
    if (this.data.sheet !== 'place-search' || !place) return;
    const { id, address, ...point } = place;
    this.edit(placeFields(this.data.searchField, { ...point, selection_source: 'manual' }));
    this.closeSheet();
  },
};

module.exports = { initialPlaceSearch, placeSearchActions };
