import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { db } from '../firebase';
import { doc, getDoc, collection, query, where, limit, getDocs, setDoc } from 'firebase/firestore';
import ProductCard from '../components/ProductCard/ProductCard';
import './ProductDetail.css'; 
import { useAuth } from '../context/AuthContext'; 
import { getDistanceFromLatLonInKm } from '../utils/geography'; 
import { BsTruck, BsInfoCircle } from 'react-icons/bs'; // Thêm icon

function ProductDetail() {
  const { productId } = useParams();
  const { currentUser, currentUserData } = useAuth();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [relatedProducts, setRelatedProducts] = useState([]);
  
  // --- NÂNG CẤP STATE ---
  const [buyType, setBuyType] = useState('retail'); // 'retail' hoặc 'wholesale'
  const [quantity, setQuantity] = useState(1);
  // ----------------------

  const [activeTab, setActiveTab] = useState('description');
  const [deliveryInfo, setDeliveryInfo] = useState(null);
  const [loadingDelivery, setLoadingDelivery] = useState(true);

  // 1. Tải sản phẩm
  useEffect(() => {
    const fetchProduct = async () => {
      setLoading(true);
      const docRef = doc(db, "fruit", productId); // Đảm bảo collection đúng
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        const data = docSnap.data();
        setProduct({ id: docSnap.id, ...data });
        
        // Tự động chọn chế độ mua mặc định
        if (data.enable_retail) setBuyType('retail');
        else if (data.enable_wholesale) {
          setBuyType('wholesale');
          setQuantity(data.wholesale_min_qty || 10);
        }
      } else {
        console.error("Không tìm thấy sản phẩm!");
      }
      setLoading(false);
    };
    fetchProduct();
  }, [productId]);

  // Effect 2: Tải sản phẩm liên quan (Giữ nguyên)
  useEffect(() => {
    if (product) {
      const fetchRelatedProducts = async () => {
        try {
          const sellerQuery = query(
            collection(db, "fruit"),
            where("seller_id", "==", product.seller_id),
            limit(4)
          );
          const categoryQuery = query(
            collection(db, "fruit"),
            where("category", "==", product.category),
            limit(4)
          );
          const [sellerSnapshot, categorySnapshot] = await Promise.all([
            getDocs(sellerQuery),
            getDocs(categoryQuery)
          ]);
          const relatedMap = new Map();
          sellerSnapshot.docs.forEach(doc => {
            if (doc.id !== product.id) relatedMap.set(doc.id, { id: doc.id, ...doc.data() });
          });
          categorySnapshot.docs.forEach(doc => {
            if (doc.id !== product.id) relatedMap.set(doc.id, { id: doc.id, ...doc.data() });
          });
          setRelatedProducts(Array.from(relatedMap.values()).slice(0, 4));
        } catch (error) {
          console.error("Lỗi tải sản phẩm liên quan:", error);
        }
      };
      fetchRelatedProducts();
    }
  }, [product]);

  // Effect 3: Tính toán giao hàng (Giữ nguyên)
  useEffect(() => {
    const fetchDeliveryInfo = async () => {
      if (!product || !currentUserData?.location) {
        setLoadingDelivery(false);
        return;
      }
      setLoadingDelivery(true);
      try {
        const buyerLoc = currentUserData.location;
        const sellerDocRef = doc(db, "users", product.seller_id);
        const sellerSnap = await getDoc(sellerDocRef);
        
        if (sellerSnap.exists() && sellerSnap.data().location) {
          const sellerLoc = sellerSnap.data().location;
          const distance = getDistanceFromLatLonInKm(buyerLoc.lat, buyerLoc.lng, sellerLoc.lat, sellerLoc.lng);
          let time = "3-5 ngày";
          if (distance < 10) time = "Trong ngày";
          else if (distance < 100) time = "1-2 ngày";
          
          setDeliveryInfo({ distance: distance.toFixed(1), time: time });
        }
      } catch (error) {
        console.error("Lỗi tính giao hàng:", error);
      }
      setLoadingDelivery(false);
    };
    fetchDeliveryInfo();
  }, [product, currentUserData]);

  // 2. XỬ LÝ SỐ LƯỢNG (VALIDATION)
  const handleQuantityChange = (amount) => {
    setQuantity(prev => {
      const newValue = prev + amount;
      
      // Nếu đang mua sỉ, không được thấp hơn mức tối thiểu
      if (buyType === 'wholesale') {
        return Math.max(product.wholesale_min_qty || 1, newValue);
      }
      // Nếu mua lẻ, tối thiểu là 1
      return Math.max(1, newValue);
    });
  };

  // Khi chuyển đổi loại hình mua, cập nhật lại số lượng
  useEffect(() => {
    if (!product) return;
    if (buyType === 'wholesale') {
      setQuantity(Math.max(quantity, product.wholesale_min_qty || 10));
    } else {
      setQuantity(1);
    }
  }, [buyType, product]);

  // 3. XỬ LÝ THÊM VÀO GIỎ
  const handleAddToCart = async () => {
    if (!currentUser) {
      alert("Vui lòng đăng nhập để thêm vào giỏ hàng!");
      return;
    }
    if (!product) return;

    const cartItemRef = doc(db, "carts", currentUser.uid, "items", product.id);

    try {
      // Xác định giá dựa trên loại hình mua
      let finalPrice = product.price_vnd;
      let finalDiscount = product.discount || 0;
      
      if (buyType === 'wholesale') {
        finalPrice = product.wholesale_price;
        finalDiscount = 0; // Thường giá sỉ không áp dụng discount bán lẻ
      }

      await setDoc(cartItemRef, {
        name: product.name,
        image_url: product.image_url,
        
        // Lưu thông tin giá đã chốt
        price_vnd: finalPrice,
        discount: finalDiscount,
        buy_type: buyType, // Lưu loại hình mua ('retail'/'wholesale')
        
        seller_id: product.seller_id,
        quantity: quantity,
        farm_id: product.farm_id,
        farm_name: product.farm_name,
        farm_location: product.farm_location 
      }, { merge: true });

      alert(`Đã thêm ${quantity}kg (${buyType === 'retail' ? 'Lẻ' : 'Sỉ'}) vào giỏ hàng!`);
    } catch (error) {
      console.error("Lỗi khi thêm vào giỏ: ", error);
      alert("Đã xảy ra lỗi.");
    }
  };

  if (loading || !product) return <div className="product-detail-loading">Đang tải...</div>;
  
  // Tính giá hiển thị
  const currentPrice = buyType === 'retail' ? product.price_vnd : product.wholesale_price;
  const currentDiscount = buyType === 'retail' ? (product.discount || 0) : 0;
  const displayPrice = currentPrice - (currentPrice * currentDiscount / 100);

  return (
    <div className="product-detail-container">
      <section className="detail-section-main">
        <div className="product-image-gallery">
          <img src={product.image_url} alt={product.name} className="main-product-image" />
          {/* Nếu có gallery, có thể render thêm ở đây */}
        </div>

        <div className="product-info">
          <h1 className="product-title">{product.name}</h1>
          
          {/* --- 4. BỘ CHỌN LOẠI HÌNH MUA (MỚI) --- */}
          <div className="buy-type-selector">
            {product.enable_retail && (
              <button 
                className={`type-btn ${buyType === 'retail' ? 'active' : ''}`}
                onClick={() => setBuyType('retail')}
              >
                Mua Lẻ
              </button>
            )}
            {product.enable_wholesale && (
              <button 
                className={`type-btn ${buyType === 'wholesale' ? 'active' : ''}`}
                onClick={() => setBuyType('wholesale')}
              >
                Mua Sỉ
              </button>
            )}
          </div>

          {/* Hiển thị giá theo loại đã chọn */}
          <div className="product-prices">
            <span className="final-price">{displayPrice.toLocaleString('vi-VN')}đ/kg</span>
            {currentDiscount > 0 && (
              <span className="original-price">{currentPrice.toLocaleString('vi-VN')}đ</span>
            )}
            {currentDiscount > 0 && (
              <span className="discount-badge">-{currentDiscount}%</span>
            )}
          </div>

          {/* Thông báo logic nghiệp vụ */}
          {buyType === 'retail' && (
            <div className="business-logic-note">
              <BsInfoCircle /> 
              <span>Đơn lẻ sẽ được gom và giao khi đủ chuyến tại khu vực của bạn.</span>
            </div>
          )}
          {buyType === 'wholesale' && (
            <div className="business-logic-note wholesale">
              <BsInfoCircle /> 
              <span>Giá sỉ áp dụng cho đơn hàng tối thiểu <strong>{product.wholesale_min_qty}kg</strong>.</span>
            </div>
          )}

          <p className="product-short-description">{product.description}</p>
          
          <div className="product-seller-info">
            Bán bởi: <Link to={`/profile/${product.seller_id}`}>Tên Người Bán</Link>
          </div>

          <div className="product-actions">
            <div className="quantity-selector">
              <button onClick={() => handleQuantityChange(-1)}>-</button>
              <span>{quantity}</span>
              <button onClick={() => handleQuantityChange(1)}>+</button>
            </div>
            <button className="btn-add-to-cart" onClick={handleAddToCart}>
              {buyType === 'retail' ? 'Thêm vào giỏ' : 'Đặt Sỉ'}
            </button>
          </div>
          
          {/* --- ƯỚC LƯỢNG GIAO HÀNG --- */}
          <div className="delivery-estimation-box">
            <div className="delivery-icon"><BsTruck /></div>
            <div className="delivery-info">
              {loadingDelivery ? (
                <span>Đang tính toán...</span>
              ) : deliveryInfo ? (
                <>
                  <span>Giao đến: {currentUserData.addressCity}</span>
                  <strong>Ước tính: {deliveryInfo.time}</strong>
                  <span>(Khoảng cách {deliveryInfo.distance} km)</span>
                </>
              ) : (
                <span>Vui lòng <Link to="/profile/edit">cập nhật vị trí</Link> để ước tính.</span>
              )}
            </div>
          </div>
        </div>
      </section>
      
      {/* ===== SECTION 2: MÔ TẢ & GỢI Ý ===== */}
      <section className="product-extra-details">
        <nav className="details-tabs">
          <button 
            className={`tab-btn ${activeTab === 'description' ? 'active' : ''}`}
            onClick={() => setActiveTab('description')}
          >
            Mô tả Chi tiết
          </button>
          <button 
            className={`tab-btn ${activeTab === 'usage' ? 'active' : ''}`}
            onClick={() => setActiveTab('usage')}
          >
            Cách sử dụng
          </button>
          <button 
            className={`tab-btn ${activeTab === 'recipes' ? 'active' : ''}`}
            onClick={() => setActiveTab('recipes')}
          >
            Gợi ý món ăn
          </button>
        </nav>
        <div className="tab-content">
          {activeTab === 'description' && (
            <div dangerouslySetInnerHTML={{ __html: product.long_description || "Chưa có mô tả chi tiết." }} />
          )}
          {activeTab === 'usage' && (
            <div dangerouslySetInnerHTML={{ __html: product.usage_instructions || "Chưa có hướng dẫn sử dụng." }} />
          )}
          {activeTab === 'recipes' && (
            <div dangerouslySetInnerHTML={{ __html: product.recipe_recommendations || "Chưa có gợi ý món ăn." }} />
          )}
        </div>
      </section>

      {/* ===== SECTION 3: SẢN PHẨM LIÊN QUAN ===== */}
      <section className="related-products-section">
        <h2>Sản phẩm liên quan</h2>
        <div className="product-grid-shop">
          {relatedProducts.length > 0 ? (
            relatedProducts.map(relProduct => (
              <ProductCard key={relProduct.id} product={relProduct} />
            ))
          ) : (
            <p>Không có sản phẩm liên quan.</p>
          )}
        </div>
      </section>
    </div>
  );
}

export default ProductDetail;