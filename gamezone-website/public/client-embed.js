/**
 * GameHubSoft Universal Booking Client SDK (Vanilla Browser & ES Module)
 * Embeddable on any external website (WordPress, Squarespace, Wix, custom HTML).
 */
(function (global, factory) {
  if (typeof exports === 'object' && typeof module !== 'undefined') {
    module.exports = factory();
  } else if (typeof define === 'function' && define.amd) {
    define(factory);
  } else {
    global.BookingClient = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  class BookingClient {
    constructor(config = {}) {
      this.baseUrl = config.baseUrl || 'http://localhost:8080';
      this.apiKey = config.apiKey || null;
      this.tenantSlug = config.tenantSlug || 'gamezone';
      this.razorpayKeyId = config.razorpayKeyId || null;
    }

    getHeaders() {
      const headers = {
        'Content-Type': 'application/json',
        'X-Tenant-Slug': this.tenantSlug,
      };
      if (this.apiKey) {
        headers['X-API-Key'] = this.apiKey;
      }
      return headers;
    }

    async request(path, options = {}) {
      const url = `${this.baseUrl}${path}`;
      const response = await fetch(url, {
        ...options,
        headers: {
          ...this.getHeaders(),
          ...options.headers,
        },
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        const message = data.error?.message || 'Booking API error';
        const error = new Error(message);
        error.code = data.error?.code;
        error.details = data.error?.details;
        error.status = response.status;
        throw error;
      }

      return data.data;
    }

    async getStations(date = new Date().toISOString().split('T')[0]) {
      return this.request(`/v1/stations?date=${encodeURIComponent(date)}`);
    }

    async holdSlot(bookingParams) {
      return this.request('/v1/bookings/hold', {
        method: 'POST',
        body: JSON.stringify(bookingParams),
      });
    }

    async verifyPayment(paymentDetails) {
      return this.request('/v1/payments/verify', {
        method: 'POST',
        body: JSON.stringify(paymentDetails),
      });
    }

    async getPointsBalance(email) {
      return this.request(`/v1/points/balance?email=${encodeURIComponent(email)}`);
    }

    async requestPointOtp(params) {
      return this.request('/v1/points/send-otp', {
        method: 'POST',
        body: JSON.stringify(params),
      });
    }

    async payWithPoints(params) {
      return this.request('/v1/points/pay', {
        method: 'POST',
        body: JSON.stringify(params),
      });
    }

    async adminCreditPoints(params) {
      return this.request('/v1/points/admin/credit', {
        method: 'POST',
        body: JSON.stringify(params),
      });
    }
  }

  return BookingClient;
});
