const config = require('../../config/runtime');
const { placeFields, places: knownPlaces } = require('../../domain/conditions');
const { requestJson } = require('../../services/http');

const initialPlaceSearch = {
  searchField: '', placeKeyword: '', placeMatches: [], searchingPlaces: false, placeSearchMessage: '',
};

async function searchMapPlaces(term) {
  const { places } = await requestJson(wx, config, '/api/v1/journey-places?q=' + encodeURIComponent(term));
  if (!Array.isArray(places)) throw new Error('地点搜索返回的数据格式有误。');
  return places;
}

function placeSelection(place) {
  const { id, address, ...point } = place;
  return { ...point, selection_source: 'manual' };
}

const placeSearchActions = {
  resetPlaceReview() {
    this.placeReviewOperations = {};
    this.setData({ reviewPlaceFields: [], reviewPlaces: {}, reviewPlacesPending: false });
  },

  stagePlaceReview(queries) {
    const reviewPlaces = { ...this.data.reviewPlaces };
    for (const field of ['origin', 'destination']) {
      const terms = queries[field];
      if (Array.isArray(terms) && terms.length) {
        reviewPlaces[field] = {
          terms, keyword: terms.length === 1 ? terms[0] : '', label: terms.join(' / '),
          searching: false, matches: [], message: '', selected: '',
        };
      }
    }
    this.placeReviewOperations = {};
    this.setData({ reviewPlaceFields: Object.keys(reviewPlaces), reviewPlaces, reviewPlacesPending: true });
  },

  updatePlaceReview(field, review) {
    const reviewPlaces = { ...this.data.reviewPlaces, [field]: review };
    this.setData({ reviewPlaces, reviewPlacesPending: Object.values(reviewPlaces).some(item => !item.selected) });
  },

  changeReviewKeyword(event) {
    const { field } = event.currentTarget.dataset;
    const review = this.data.reviewPlaces[field];
    if (!review || this.data.opening || this.data.parsing) return;
    delete this.placeReviewOperations[field];
    if (review.selected) this.applyReviewSelection(field, null);
    this.updatePlaceReview(field, {
      ...review, keyword: event.detail.value, searching: false, selected: '', matches: [], message: '',
    });
  },

  async searchReviewPlaces(event) {
    const { field } = event.currentTarget.dataset;
    const review = this.data.reviewPlaces[field];
    if (!review || review.searching || this.data.opening || this.data.parsing) return;
    const term = review.keyword.trim();
    if ((!term && review.terms.length === 1) || (term && (term.length < 2 || term.length > 40))) {
      this.updatePlaceReview(field, { ...review, message: '请输入 2 至 40 个字的地名或地址。' });
      return;
    }
    if (review.selected) this.applyReviewSelection(field, null);
    const operation = {};
    this.placeReviewOperations[field] = operation;
    this.updatePlaceReview(field, { ...review, selected: '', searching: true, matches: [], message: '' });
    const terms = term ? [term] : review.terms;
    const responses = await Promise.allSettled(terms.map(name => {
      const known = knownPlaces.find(point => point.name === name && !['O', 'D'].includes(point.place_id));
      return known ? [{ ...known, id: known.place_id, address: '' }] : searchMapPlaces(name);
    }));
    if (this.placeReviewOperations[field] !== operation) return;
    delete this.placeReviewOperations[field];
    const matches = [...new Map(responses.flatMap(result => result.status === 'fulfilled' ? result.value : [])
      .map(place => [place.id, place])).values()];
    const failed = responses.some(result => result.status === 'rejected');
    const message = matches.length
      ? (failed ? '部分地点搜索失败，可重试或修改地名。' : '')
      : (failed ? '地点搜索暂时不可用，请重试。' : '未找到匹配地点，请补充区名或地址后重试。');
    this.updatePlaceReview(field, { ...review, selected: '', searching: false, matches, message });
  },

  chooseReviewPlace(event) {
    const { field, index } = event.currentTarget.dataset;
    const review = this.data.reviewPlaces[field];
    const place = review?.matches[Number(index)];
    if (!place || this.data.opening || this.data.parsing) return;
    this.applyReviewSelection(field, placeSelection(place));
    this.updatePlaceReview(field, {
      ...review, keyword: place.name, selected: place.name, matches: [], message: '',
    });
  },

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
      const places = await searchMapPlaces(term);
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
    this.edit(placeFields(this.data.searchField, placeSelection(place)));
    this.closeSheet();
  },
};

module.exports = { initialPlaceSearch, placeSearchActions };
