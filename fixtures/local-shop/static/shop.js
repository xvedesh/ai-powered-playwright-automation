// Client-side behaviour for the local shop fixture (no frameworks, no external calls).
(function () {
  'use strict';

  var modal = document.getElementById('cartModal');

  function showError(scope, message) {
    var alert = (scope && scope.querySelector('.alert-danger')) || document.querySelector('.alert-danger');
    if (!alert) {
      return;
    }
    alert.textContent = message;
    alert.hidden = false;
  }

  function send(method, url, body) {
    return fetch(url, {
      method: method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin'
    }).then(function (response) {
      return response.json().then(function (payload) {
        return { ok: response.ok, status: response.status, payload: payload };
      });
    });
  }

  function addToCart(productId, quantity, scope) {
    return send('POST', '/api/cart/items', { productId: productId, quantity: quantity }).then(function (result) {
      if (!result.ok) {
        showError(scope, result.payload.message || 'Could not add the product to the cart.');
        return;
      }
      if (modal) {
        modal.hidden = false;
      }
    });
  }

  document.addEventListener('click', function (event) {
    var target = event.target instanceof Element ? event.target : null;
    if (!target) {
      return;
    }

    var listingAdd = target.closest('a.add-to-cart');
    if (listingAdd) {
      event.preventDefault();
      addToCart(Number(listingAdd.getAttribute('data-product-id')), 1, listingAdd.closest('section'));
      return;
    }

    var detailAdd = target.closest('button.cart');
    if (detailAdd) {
      event.preventDefault();
      var input = document.getElementById('quantity');
      var raw = input ? input.value.trim() : '1';
      var quantity = raw === '' ? null : Number(raw);
      addToCart(Number(detailAdd.getAttribute('data-product-id')), quantity, detailAdd.closest('.product-information'));
      return;
    }

    if (target.closest('.close-modal')) {
      event.preventDefault();
      if (modal) {
        modal.hidden = true;
      }
      return;
    }

    var remove = target.closest('a.cart_quantity_delete');
    if (remove) {
      event.preventDefault();
      send('DELETE', '/api/cart/items/' + remove.getAttribute('data-product-id')).then(function (result) {
        if (!result.ok) {
          showError(document, result.payload.message || 'Could not remove the product.');
          return;
        }
        window.location.reload();
      });
      return;
    }

    var placeOrder = target.closest('#place-order');
    if (placeOrder) {
      event.preventDefault();
      send('POST', '/api/orders').then(function (result) {
        if (!result.ok) {
          showError(document, result.payload.message || 'Could not place the order.');
          return;
        }
        window.location.assign('/order_placed/' + encodeURIComponent(result.payload.order.id));
      });
    }
  });
})();
