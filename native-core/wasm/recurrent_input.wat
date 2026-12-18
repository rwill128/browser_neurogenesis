(module
  (memory (export "memory") 8)
  ;; All offsets and strides are in bytes. The input at src holds n consecutive
  ;; rows of sensor readings, newest first. dz points to the newest derivatives
  ;; with a backward stride of one hidden layer per observation. Each destination
  ;; row is one hidden unit. The caller checks width, stride and n are positive
  ;; and that the entire workspace fits in eight 64KiB pages.
  ;;
  ;; Keep time as the innermost loop. Each lane starts at +0 and visits samples
  ;; in exactly the scalar order, with a separately rounded multiply and add.
  ;; Four independent pairs cover eight columns. The tail is scalar.
  (func (export "grad") (param $src i32) (param $dz i32) (param $dst i32)
            (param $width i32) (param $hiddenStride i32) (param $n i32)
    (local $unit i32) (local $column i32) (local $target i32) (local $derivative i32) (local $sample i32) (local $remaining i32)
    (local $a v128) (local $b v128) (local $c v128) (local $d v128) (local $weight v128)
    (local $sum f64)
    (loop $row
      (local.set $column (i32.const 0))
      (block $tail
        (loop $col
          (br_if $tail (i32.gt_u (i32.add (local.get $column) (i32.const 64)) (local.get $width)))
          (local.set $sample (i32.add (local.get $src) (local.get $column)))
          (local.set $derivative (i32.add (local.get $dz) (local.get $unit)))
          (local.set $remaining (local.get $n))
          (local.set $a (v128.const f64x2 0 0))
          (local.set $b (v128.const f64x2 0 0))
          (local.set $c (v128.const f64x2 0 0))
          (local.set $d (v128.const f64x2 0 0))
          (loop $time
            (local.set $weight (v128.load64_splat (local.get $derivative)))
            (local.set $a (f64x2.add (local.get $a) (f64x2.mul (local.get $weight) (v128.load (local.get $sample)))))
            (local.set $b (f64x2.add (local.get $b) (f64x2.mul (local.get $weight) (v128.load offset=16 (local.get $sample)))))
            (local.set $c (f64x2.add (local.get $c) (f64x2.mul (local.get $weight) (v128.load offset=32 (local.get $sample)))))
            (local.set $d (f64x2.add (local.get $d) (f64x2.mul (local.get $weight) (v128.load offset=48 (local.get $sample)))))
            (local.set $derivative (i32.sub (local.get $derivative) (local.get $hiddenStride)))
            (local.set $sample (i32.add (local.get $sample) (local.get $width)))
            (br_if $time (local.tee $remaining (i32.sub (local.get $remaining) (i32.const 1)))))
          (local.set $target (i32.add (local.get $dst) (local.get $column)))
          (v128.store (local.get $target) (local.get $a))
          (v128.store offset=16 (local.get $target) (local.get $b))
          (v128.store offset=32 (local.get $target) (local.get $c))
          (v128.store offset=48 (local.get $target) (local.get $d))
          (local.set $column (i32.add (local.get $column) (i32.const 64)))
          (br $col)))
      (block $end
        (loop $scalar
          (br_if $end (i32.ge_u (local.get $column) (local.get $width)))
          (local.set $sample (i32.add (local.get $src) (local.get $column)))
          (local.set $derivative (i32.add (local.get $dz) (local.get $unit)))
          (local.set $remaining (local.get $n))
          (local.set $sum (f64.const 0))
          (loop $scalarTime
            (local.set $sum (f64.add (local.get $sum) (f64.mul (f64.load (local.get $derivative)) (f64.load (local.get $sample)))))
            (local.set $derivative (i32.sub (local.get $derivative) (local.get $hiddenStride)))
            (local.set $sample (i32.add (local.get $sample) (local.get $width)))
            (br_if $scalarTime (local.tee $remaining (i32.sub (local.get $remaining) (i32.const 1)))))
          (f64.store (i32.add (local.get $dst) (local.get $column)) (local.get $sum))
          (local.set $column (i32.add (local.get $column) (i32.const 8)))
          (br $scalar)))
      (local.set $dst (i32.add (local.get $dst) (local.get $width)))
      (local.set $unit (i32.add (local.get $unit) (i32.const 8)))
      (br_if $row (i32.lt_u (local.get $unit) (local.get $hiddenStride))))
  )
)
