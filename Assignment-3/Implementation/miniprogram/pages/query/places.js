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

// 高德会同时返回车站本身、各出入口和附近商户。只在明确说出站名或具体地点时直达。
const normalized = name => name.replace(/[\s()（）]/g, '').replace(/地铁站(\d+)号?口$/, '地铁站$1号口');
const exitName = /地铁站\d+号口$/;
function reviewCandidates(places, keyword) {
  const term = normalized(keyword);
  const sameName = places.filter(place => normalized(place.name) === term);
  const stations = places.filter(place => normalized(place.name) === term + '地铁站');
  const exact = sameName.length === 1 && !stations.length ? sameName[0] : null;
  const ranked = [...new Set([...stations, ...sameName, ...places])];
  const first = ranked.filter(place => !exitName.test(normalized(place.name)) ||
    exitName.test(term)).slice(0, 3);
  const matches = [...new Set([...first, ...ranked])];
  return { matches, exact, limit: first.length || 3 };
}

const placeSearchActions = {
  resetPlaceReview() {
    this.placeReviewOperations = {};
    this.setData({ reviewPlaceFields: [], reviewPlaces: {}, reviewPlacesPending: false, reviewField: '' });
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
    const reviewPlaceFields = Object.keys(reviewPlaces);
    const reviewField = reviewPlaceFields.find(field => !reviewPlaces[field].selected);
    this.setData({ reviewPlaceFields, reviewPlaces, reviewPlacesPending: true, reviewField });
  },

  updatePlaceReview(field, review) {
    const reviewPlaces = { ...this.data.reviewPlaces, [field]: review };
    const reviewField = this.data.reviewPlaceFields.find(key => !reviewPlaces[key].selected) || '';
    this.setData({ reviewPlaces, reviewPlacesPending: Boolean(reviewField), reviewField });
  },

  changeReviewKeyword(event) {
    const { field } = event.currentTarget.dataset;
    const review = this.data.reviewPlaces[field];
    if (!review || field !== this.data.reviewField || this.data.opening || this.data.parsing) return;
    delete this.placeReviewOperations[field];
    this.updatePlaceReview(field, {
      ...review, keyword: event.detail.value, searching: false, selected: '', matches: [], message: '', editing: true,
    });
  },

  toggleReviewList(event) {
    const field = this.data.reviewField;
    const review = this.data.reviewPlaces[field];
    if (!review || review.searching) return;
    if (event.currentTarget.dataset.edit) this.updatePlaceReview(field, { ...review, editing: true });
    else this.updatePlaceReview(field, { ...review, expanded: !review.expanded });
  },

  async searchReviewPlaces(event) {
    const field = event?.currentTarget.dataset.field || this.data.reviewField;
    const review = this.data.reviewPlaces[field];
    if (!review || field !== this.data.reviewField || review.searching || this.data.opening || this.data.parsing) return;
    const term = review.keyword.trim();
    if ((!term && review.terms.length === 1) || (term && (term.length < 2 || term.length > 40))) {
      this.updatePlaceReview(field, { ...review, editing: true, message: '请输入 2 至 40 个字的地名或地址。' });
      return;
    }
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
    const candidates = [...new Map(responses.flatMap(result => result.status === 'fulfilled' ? result.value : [])
      .map(place => [place.id, place])).values()];
    const failed = responses.some(result => result.status === 'rejected');
    const { exact, matches, limit } = reviewCandidates(candidates, term);
    if (exact && !failed && terms.length === 1) return this.acceptReviewPlace(field, exact);
    const message = matches.length
      ? (failed ? '部分地点搜索失败，可重试或修改地名。' : '')
      : (failed ? '地点搜索暂时不可用，请重试。' : '未找到匹配地点，请补充区名或地址后重试。');
    this.updatePlaceReview(field, { ...review, searching: false, matches, limit, expanded: false,
      editing: !matches.length || failed, message });
  },

  chooseReviewPlace(event) {
    const { field, index } = event.currentTarget.dataset;
    const review = this.data.reviewPlaces[field];
    const place = review?.matches[Number(index)];
    if (!place || field !== this.data.reviewField || this.data.opening || this.data.parsing ||
      this.data.voiceState !== 'idle') return;
    this.acceptReviewPlace(field, place);
  },

  answerReviewByVoice(text) {
    const field = this.data.reviewField;
    const review = this.data.reviewPlaces[field];
    if (!review || review.searching) return;
    const word = normalized(text).replace(/[，。！？,.!?]/g, '').replace(/^(?:我想去|我要去|我选|选择|选|去|从)/, '')
      .replace(/出发$/, '');
    const visible = review.expanded ? review.matches : review.matches.slice(0, review.limit);
    const ordinal = word.match(/^第([一二三四五六七八1-8])(?:个|项|条)?$/);
    if (ordinal) {
      const number = Number(ordinal[1]) || '一二三四五六七八'.indexOf(ordinal[1]) + 1;
      if (visible[number - 1]) return this.acceptReviewPlace(field, visible[number - 1]);
    } else {
      const matches = review.matches.filter(place => {
        const name = normalized(place.name);
        return name === word || (word === '地铁站' && name.endsWith('地铁站')) ||
          (exitName.test(name) && /^\d+号口$/.test(word) && name.endsWith('站' + word));
      });
      if (matches.length === 1 && !(word === normalized(review.keyword) && review.matches.length > 1)) {
        return this.acceptReviewPlace(field, matches[0]);
      }
      if (word.length >= 2 && word !== normalized(review.keyword)) {
        this.updatePlaceReview(field, { ...review, keyword: word, matches: [], message: '' });
        return this.searchReviewPlaces();
      }
    }
    this.setData({ naturalError: '请说列表中的地点全名或序号，例如“第一个”。' });
  },

  acceptReviewPlace(field, place) {
    const review = this.data.reviewPlaces[field];
    this.applyReviewSelection(field, placeSelection(place));
    this.updatePlaceReview(field, {
      ...review, keyword: place.name, selected: place.name, searching: false, matches: [], message: '',
    });
    this.advanceNatural();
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
