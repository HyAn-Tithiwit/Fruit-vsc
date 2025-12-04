import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { db, storage } from '../firebase';
import { collection, addDoc, query, where, onSnapshot } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { v4 as uuidv4 } from 'uuid';
import './MyProducts.css';

function MyProducts() {
  const { currentUser, currentUserData } = useAuth();
  
  const [myProducts, setMyProducts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  
  // State form cơ bản
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [seasonMonth, setSeasonMonth] = useState('');
  
  // --- NÂNG CẤP: LOGIC SỈ / LẺ ---
  const [price, setPrice] = useState(0); // Giá bán lẻ mặc định
  const [discount, setDiscount] = useState(0);
  
  const [enableRetail, setEnableRetail] = useState(true); // Mặc định có bán lẻ
  const [enableWholesale, setEnableWholesale] = useState(false); // Bán sỉ
  const [wholesalePrice, setWholesalePrice] = useState(0);
  const [wholesaleMinQty, setWholesaleMinQty] = useState(10); // Ví dụ: tối thiểu 10kg
  // ------------------------------

  const [imageFiles, setImageFiles] = useState([]);
  const [previews, setPreviews] = useState([]);

  const [longDescription, setLongDescription] = useState('');
  const [usageInstructions, setUsageInstructions] = useState('');
  const [recipeRecommendations, setRecipeRecommendations] = useState('');
  
  const [availableFarms, setAvailableFarms] = useState([]);
  const [selectedFarmId, setSelectedFarmId] = useState('');

  // 1. Tải danh sách (Giữ nguyên)
  useEffect(() => {
    if (!currentUser) return;
    setLoading(true);

    const q = query(
      collection(db, "fruit"), 
      where("seller_id", "==", currentUser.uid)
    );
    const unsubscribe = onSnapshot(q, (querySnapshot) => {
      const productsData = [];
      querySnapshot.forEach((doc) => {
        productsData.push({ id: doc.id, ...doc.data() });
      });
      setMyProducts(productsData);
      setLoading(false);
    });

    if (currentUserData && currentUserData.farms) {
      const farmsArray = Object.entries(currentUserData.farms).map(([id, data]) => ({
        id: id,
        ...data 
      }));
      setAvailableFarms(farmsArray);
      if (farmsArray.length > 0) setSelectedFarmId(farmsArray[0].id);
    }

    return () => unsubscribe();
  }, [currentUser, currentUserData]);

  const handleImageChange = (e) => {
    if (e.target.files) {
      const filesArray = Array.from(e.target.files);
      setImageFiles(prev => [...prev, ...filesArray]); 
      const newPreviews = filesArray.map(file => URL.createObjectURL(file));
      setPreviews(prev => [...prev, ...newPreviews]);
    }
  };

  const removeSelectedImage = (index) => {
    const newFiles = [...imageFiles];
    newFiles.splice(index, 1);
    setImageFiles(newFiles);
    const newPreviews = [...previews];
    newPreviews.splice(index, 1);
    setPreviews(newPreviews);
  };

  const handleSubmitProduct = async (e) => {
    e.preventDefault();
    if (imageFiles.length === 0 || !currentUser || !selectedFarmId) {
      alert("Vui lòng điền thông tin, chọn ảnh và vườn.");
      return;
    }
    
    // Validate: Phải chọn ít nhất 1 hình thức bán
    if (!enableRetail && !enableWholesale) {
        alert("Bạn phải chọn ít nhất một hình thức bán (Lẻ hoặc Sỉ).");
        return;
    }

    setUploading(true);
    try {
      const selectedFarm = availableFarms.find(f => f.id === selectedFarmId);
      if (!selectedFarm) throw new Error("Không tìm thấy thông tin vườn.");

      const uploadPromises = imageFiles.map(async (file) => {
        const imageRef = ref(storage, `fruit_images/${uuidv4()}_${file.name}`);
        const snapshot = await uploadBytes(imageRef, file);
        return await getDownloadURL(snapshot.ref);
      });

      const imageUrls = await Promise.all(uploadPromises);
      const seasonArray = seasonMonth.split(',').map(s => parseInt(s.trim())).filter(n => !isNaN(n));

      await addDoc(collection(db, "fruit"), {
        name: name,
        description: description,
        category: category,
        season_month: seasonArray,
        image_url: imageUrls[0],
        gallery_images: imageUrls,
        
        // --- LƯU THÔNG TIN GIÁ & SỈ/LẺ ---
        price_vnd: Number(price), // Giá lẻ gốc
        discount: Number(discount),
        
        enable_retail: enableRetail,
        
        enable_wholesale: enableWholesale,
        wholesale_price: enableWholesale ? Number(wholesalePrice) : 0,
        wholesale_min_qty: enableWholesale ? Number(wholesaleMinQty) : 0,
        // ---------------------------------

        seller_id: currentUser.uid,
        order_count: 0,
        rating_avg: 0,
        createdAt: new Date(),
        long_description: longDescription,
        usage_instructions: usageInstructions,
        recipe_recommendations: recipeRecommendations,
        farm_id: selectedFarm.id,
        farm_name: selectedFarm.name,
        farm_location: selectedFarm.location
      });

      // Reset form
      setName(''); setDescription(''); setPrice(0); setDiscount(0);
      setCategory(''); setSeasonMonth(''); setLongDescription('');
      setUsageInstructions(''); setRecipeRecommendations('');
      setImageFiles([]); setPreviews([]);
      setEnableWholesale(false); setWholesalePrice(0); setWholesaleMinQty(10);
      
      alert("Đăng bán sản phẩm thành công!");

    } catch (error) {
      console.error("Lỗi khi đăng sản phẩm: ", error);
      alert("Đã xảy ra lỗi khi đăng sản phẩm.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="my-products-container">
      <div className="product-form-container">
        <h2>Đăng bán sản phẩm mới</h2>
        <form onSubmit={handleSubmitProduct} className="product-form">
          
          <div className="form-group">
            <label>Gửi hàng từ Vườn/Kho*</label>
            <select value={selectedFarmId} onChange={(e) => setSelectedFarmId(e.target.value)} required>
              <option value="" disabled>-- Chọn một vườn --</option>
              {availableFarms.map(farm => (
                <option key={farm.id} value={farm.id}>{farm.name}</option>
              ))}
            </select>
          </div>
          <hr className="form-divider" />
          
          <div className="form-group">
            <label>Tên sản phẩm*</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          
          {/* --- KHU VỰC THIẾT LẬP GIÁ --- */}
          <div className="pricing-section-box">
            <h4>Thiết lập Giá & Hình thức bán</h4>
            
            {/* 1. BÁN LẺ */}
            <div className="sale-type-row">
              <label className="checkbox-label">
                <input 
                  type="checkbox" 
                  checked={enableRetail} 
                  onChange={(e) => setEnableRetail(e.target.checked)} 
                />
                Bán Lẻ (Người mua mua số lượng nhỏ)
              </label>
            </div>
            {enableRetail && (
              <div className="form-grid-2 indented">
                <div className="form-group">
                  <label>Giá Bán Lẻ (VNĐ/kg)*</label>
                  <input type="number" value={price} onChange={(e) => setPrice(e.target.value)} required={enableRetail} />
                </div>
                <div className="form-group">
                  <label>Giảm giá (%)</label>
                  <input type="number" value={discount} onChange={(e) => setDiscount(e.target.value)} />
                </div>
              </div>
            )}

            <hr className="inner-divider" />

            {/* 2. BÁN SỈ */}
            <div className="sale-type-row">
              <label className="checkbox-label">
                <input 
                  type="checkbox" 
                  checked={enableWholesale} 
                  onChange={(e) => setEnableWholesale(e.target.checked)} 
                />
                Bán Sỉ (Bán buôn)
              </label>
            </div>
            {enableWholesale && (
              <div className="form-grid-2 indented">
                <div className="form-group">
                  <label>Giá Sỉ (VNĐ/kg)*</label>
                  <input type="number" value={wholesalePrice} onChange={(e) => setWholesalePrice(e.target.value)} required={enableWholesale} />
                </div>
                <div className="form-group">
                  <label>Số lượng tối thiểu (kg)*</label>
                  <input type="number" value={wholesaleMinQty} onChange={(e) => setWholesaleMinQty(e.target.value)} required={enableWholesale} />
                </div>
              </div>
            )}
          </div>
          {/* ----------------------------- */}

          <div className="form-group">
            <label>Mô tả ngắn*</label>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} required />
          </div>
          
          <div className="form-grid-2">
            <div className="form-group">
              <label>Danh mục (VD: Cam, Táo)*</label>
              <input type="text" value={category} onChange={(e) => setCategory(e.target.value)} required />
            </div>
            <div className="form-group">
              <label>Tháng mùa vụ (VD: 6,7,8)</label>
              <input type="text" value={seasonMonth} onChange={(e) => setSeasonMonth(e.target.value)} />
            </div>
          </div>
          
          {/* Các trường mô tả dài */}
          <div className="form-group">
            <label>Mô tả chi tiết</label>
            <textarea className="long-description" value={longDescription} onChange={(e) => setLongDescription(e.target.value)} />
          </div>
          {/* ... (Usage & Recipe inputs giống cũ) ... */}

          <div className="form-group">
            <label>Ảnh sản phẩm (Chọn nhiều ảnh)*</label>
            <input type="file" accept="image/*" multiple onChange={handleImageChange} />
            <div className="image-preview-grid">
              {previews.map((src, index) => (
                <div key={index} className="preview-item">
                  <img src={src} alt="preview" />
                  <button type="button" className="remove-img-btn" onClick={() => removeSelectedImage(index)}>&times;</button>
                </div>
              ))}
            </div>
          </div>

          <button type="submit" className="btn-submit" disabled={uploading}>
            {uploading ? 'Đang tải lên...' : 'Đăng bán'}
          </button>
        </form>
      </div>
      <div className="product-list-container">
        {/* List sản phẩm giữ nguyên */}
      </div>
    </div>
  );
}
export default MyProducts;