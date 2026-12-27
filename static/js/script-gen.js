/* ================================================================
   ARABIC AI STUDIO — Free Smart Arabic Script Generator
   100% Free, Zero API Keys | Supports MSA, Egyptian, Gulf, Sudanese
   ================================================================ */

window.ArabicScriptGenerator = (function () {
  const DIALECTS = {
    msa: {
      hooks: {
        energetic: (t) => `توقّف لحظة! إليك الحقيقة الأهم حول «${t}» التي يغفل عنها الكثيرون.`,
        cinema: (t) => `في عالم يتغيّر كل ثانية، تبرز فكرة واحدة تستحق انتباهك: ${t}.`,
        edu: (t) => `هل تساءلت يوماً كيف تبدأ مع «${t}» بأبسط طريقة ممكنة؟ دعنا نشرحها معاً.`,
        bold: (t) => `معظم الناس يخطئون عند التعامل مع «${t}»... والسبب أبسط مما تتخيّل.`,
      },
      cta: 'إذا أعجبك الفيديو، احفظه الآن وشاركه مع من يحتاجه، وتابعنا للمزيد.',
      kickers: ['خطاف البداية', 'النقطة الأولى', 'السر الأهم', 'الخطوة العملية', 'معلومة ذهبية', 'الخلاصة'],
    },
    eg: {
      hooks: {
        energetic: (t) => `استنى ثانية واحدة! تعرف إن موضوع «${t}» أسهل وأقوى مما كنت فاكر؟`,
        cinema: (t) => `في وسط الزحمة دي كلها، في فكرة واحدة ممكن تغيّر يومك بجد: ${t}.`,
        edu: (t) => `خلّيني أشرحلك «${t}» ببساطة ومن غير تعقيد في أقل من دقيقة.`,
        bold: (t) => `أغلب الناس بتغلط في «${t}» من أول خطوة... تعالى أقولك الصح فين.`,
      },
      cta: 'لو الكلام ده فادك، اعمل حفظ للفيديو وشيره مع صحابك واستنى الفيديو الجاي.',
      kickers: ['البداية', 'أول حاجة', 'السر هنا', 'طبّقها إزاي', 'خد بالك', 'الخلاصة'],
    },
    gulf: {
      hooks: {
        energetic: (t) => `وقف شوي! خلني أقولك أهم سر عن «${t}» ممكن يغيّر نظرتك تماماً.`,
        cinema: (t) => `بين كل التطورات السريعة اليوم، موضوع «${t}» صار يستاهل فعلاً وقفة.`,
        edu: (t) => `اليوم بشرحلك «${t}» بخطوات سهلة وواضحة تطبّقها مباشرة من جوالك.`,
        bold: (t) => `كثير ناس يفهمون «${t}» غلط... واليوم بنوضح لك الصورة كاملة.`,
      },
      cta: 'إذا استفدت من المقطع لا تنسى تحفظه وتشاركه، وتابع الحساب لجديد المحتوى.',
      kickers: ['البداية', 'النقطة الأولى', 'السر الأهم', 'الطريقة', 'نصيحة', 'الخلاصة'],
    },
    sd: {
      hooks: {
        energetic: (t) => `أقيف دقيقة! موضوع «${t}» دا أبسط وأجمل مما بتتخيل، خلينا نوريك كيف.`,
        cinema: (t) => `وسط تسارع الحياة اليوم، في فكرة واحدة بتفرق جد في مشوارك: ${t}.`,
        edu: (t) => `الليلة حنشرح ليك «${t}» ببساطة شديدة وبخطوات عملية من تلفونك بس.`,
        bold: (t) => `ناس كتار بيغلطوا في بداية «${t}»... تعال نصلّح الفكرة سوا خطوة بخطوة.`,
      },
      cta: 'لو عجبك الفيديو ما تنسى تحفظه وتشاركه مع أصحابك، وخليك قريب للجديد الجاي.',
      kickers: ['البداية', 'الخطوة الأولى', 'النقطة المهمة', 'كيف تطبّق', 'نصيحة سريعة', 'الختام'],
    },
  };

  const CATEGORY_BODIES = {
    tech: {
      presets: ['tech_teal', 'cinema_amber', 'studio_broadcast', 'minimal_luxe'],
      titles: [
        'التحول الذكي بدأ الآن',
        'أدوات مجانية في جيبك',
        'سر السرعة والإنتاجية',
        'كيف تبدأ بدون تكلفة؟',
        'المستقبل يصنعه المبادرون',
      ],
      lines: [
        (t) => `الأدوات الذكية الحديثة تختصر ساعات من العمل اليدوي في موضوع ${t} وتمنحك نتائج احترافية.`,
        (t) => `لا تحتاج إلى حاسوب ضخم أو اشتراكات شهرية؛ هاتفك فقط يكفي لصناعة محتوى مميز عن ${t}.`,
        (t) => `ابدأ بأداة واحدة مجانية، جرّبها اليوم، وطوّر أسلوبك مع كل مشروع جديد تنفّذه.`,
        (t) => `الذكاء الاصطناعي لا يحل مكان إبداعك، بل يضاعف قدرتك على تحويل الأفكار إلى واقع مرئي.`,
      ],
      sfx: ['impact', 'whoosh', 'pop', 'chime', 'ding', 'rise'],
    },
    motivation: {
      presets: ['warm_horizon', 'emerald_calm', 'cinema_amber', 'minimal_luxe'],
      titles: [
        'خطوة واحدة تكفي للانطلاق',
        'الاستمرارية تهزم الكمال',
        'ركّز على ما تتحكم به',
        'اصنع عادتك الجديدة اليوم',
        'نتيجتك تبدأ بقرار صغير',
      ],
      lines: [
        (t) => `الفرق الحقيقي في ${t} لا تصنعه البداية المثالية، بل الالتزام الهادئ كل يوم.`,
        (t) => `قسّم هدفك إلى خطوات صغيرة جداً حتى يصبح التنفيذ سهلاً ولا مجال للتسويف.`,
        (t) => `احتفل بالتقدم البسيط؛ لأن التراكم اليومي هو ما يصنع التحولات الكبرى في النهاية.`,
        (t) => `امنح نفسك فرصة واحدة جادة اليوم، وستشكر نفسك عليها بعد بضعة أسابيع.`,
      ],
      sfx: ['rise', 'chime', 'whoosh', 'pop', 'ding', 'impact'],
    },
    facts: {
      presets: ['studio_broadcast', 'tech_teal', 'cinema_amber', 'warm_horizon'],
      titles: [
        'حقيقة مدهشة قد تفاجئك',
        'تفاصيل خفية وراء المشهد',
        'كيف يحدث هذا فعلاً؟',
        'الرقم الذي يغيّر الفكرة',
        'خلاصة تستحق المشاركة',
      ],
      lines: [
        (t) => `عندما ننظر عن قرب إلى ${t} نكتشف تفاصيل دقيقة لم نكن ننتبه إليها من قبل.`,
        (t) => `العلماء والباحثون يؤكدون أن أبسط الظواهر تخفي وراءها أنظمة مذهلة ومترابطة.`,
        (t) => `ما يبدو مستحيلاً اليوم يصبح مع الفهم الصحيح بديهياً وسهل التفسير للجميع.`,
        (t) => `لهذا السبب تحديداً يبقى الفضول العلمي هو أجمل وسيلة لاكتشاف العالم من حولنا.`,
      ],
      sfx: ['impact', 'ding', 'whoosh', 'pop', 'rise', 'chime'],
    },
    promo: {
      presets: ['cinema_amber', 'minimal_luxe', 'warm_horizon', 'tech_teal'],
      titles: [
        'حل ذكي يوفّر وقتك',
        'مصمم لسهولة استخدامك',
        'نتائج واضحة من اليوم الأول',
        'عرض مميز لا يُفوّت',
        'ابدأ تجربتك الآن',
      ],
      lines: [
        (t) => `مع ${t} تحصل على تجربة عملية سريعة تمنحك النتيجة التي تبحث عنها بأقل مجهود.`,
        (t) => `صُمّم بعناية ليعمل بسلاسة تامة على هاتفك ويختصر عليك الوقت والتكلفة.`,
        (t) => `سواء كنت مبتدئاً أو محترفاً، ستجد كل ما تحتاجه مرتباً في مكان واحد واضح.`,
        (t) => `جرّب الفكرة اليوم واكتشف بنفسك الفارق الواضح في جودة عملك وسرعة إنجازك.`,
      ],
      sfx: ['impact', 'pop', 'whoosh', 'ding', 'chime', 'rise'],
    },
    story: {
      presets: ['warm_horizon', 'cinema_amber', 'emerald_calm', 'minimal_luxe'],
      titles: [
        'بداية القصة',
        'اللحظة الفارقة',
        'حين تغيّر كل شيء',
        'الدرس الحقيقي',
        'نهاية ملهمة',
      ],
      lines: [
        (t) => `بدأت القصة بفكرة بسيطة حول ${t} لم يتوقّع أحد أنها ستترك كل هذا الأثر.`,
        (t) => `واجهت تحديات كثيرة في البداية، وكان التوقف هو الخيار الأسهل في تلك اللحظة.`,
        (t) => `لكن خطوة واحدة جادة قلبت الموازين وفتحت باباً جديداً لم يكن في الحسبان.`,
        (t) => `وفي النهاية تبيّن أن أهم نجاح هو أن تواصل المحاولة حين يتراجع الآخرون.`,
      ],
      sfx: ['rise', 'whoosh', 'impact', 'chime', 'ding', 'pop'],
    },
    news: {
      presets: ['studio_broadcast', 'tech_teal', 'minimal_luxe', 'cinema_amber'],
      titles: [
        'تطوّر لافت في المشهد',
        'أبرز ما جاء في التقرير',
        'ماذا يعني هذا للجميع؟',
        'النظرة المستقبلية',
        'ملخص سريع',
      ],
      lines: [
        (t) => `يشهد ملف ${t} تحوّلات متسارعة جذبت اهتمام المتابعين والمختصين خلال الفترة الأخيرة.`,
        (t) => `التركيز الأكبر يتجه نحو تبسيط الحلول وإتاحتها للجميع بتكلفة أقل وسرعة أعلى.`,
        (t) => `المراقبون يرون أن الأشهر القادمة ستحمل فرصاً واضحة لمن يستعد لها مبكراً.`,
        (t) => `ابقَ مطلعاً على التحديثات وقيّم كيف يمكنك الاستفادة من هذا التغيّر في مجالك.`,
      ],
      sfx: ['impact', 'ding', 'whoosh', 'pop', 'rise', 'chime'],
    },
  };

  function generate({ topic, category, dialect, count, tone }, variant = 0) {
    const cleanTopic = (topic || '').trim() || 'صناعة الفيديو بالذكاء الاصطناعي من الهاتف';
    const d = DIALECTS[dialect] || DIALECTS.msa;
    const c = CATEGORY_BODIES[category] || CATEGORY_BODIES.tech;
    const totalScenes = Math.max(3, Math.min(6, Number(count) || 4));
    const scenes = [];

    const motions = ['rise', 'pop', 'scale', 'slide'];
    const transitions = ['fade', 'slide', 'zoom', 'flash'];

    // Scene 1: Hook
    const hookText = d.hooks[tone] ? d.hooks[tone](cleanTopic) : d.hooks.energetic(cleanTopic);
    scenes.push({
      id: `gen-${Date.now()}-1`,
      kicker: d.kickers[0],
      title: cleanTopic.length <= 36 ? cleanTopic : c.titles[variant % c.titles.length],
      text: hookText,
      duration: 5.0,
      preset: c.presets[variant % c.presets.length],
      motion: motions[variant % motions.length],
      transition: transitions[0],
      sfx: c.sfx[0],
      bgImage: null,
      audioUrl: null,
      audioSource: null,
    });

    // Middle body scenes
    const bodyCount = totalScenes - 2;
    for (let i = 0; i < bodyCount; i++) {
      const idx = (i + variant) % c.lines.length;
      const tIdx = (i + variant + 1) % c.titles.length;
      scenes.push({
        id: `gen-${Date.now()}-${i + 2}`,
        kicker: d.kickers[i + 1] || `مشهد ${i + 2}`,
        title: c.titles[tIdx],
        text: c.lines[idx](cleanTopic),
        duration: 5.5,
        preset: c.presets[(i + 1 + variant) % c.presets.length],
        motion: motions[(i + 1 + variant) % motions.length],
        transition: transitions[(i + 1) % 3],
        sfx: c.sfx[(i + 1) % c.sfx.length],
        bgImage: null,
        audioUrl: null,
        audioSource: null,
      });
    }

    // Final CTA scene
    scenes.push({
      id: `gen-${Date.now()}-${totalScenes}`,
      kicker: d.kickers[5] || 'الخلاصة',
      title: 'ابدأ الآن وشارك الفيديو',
      text: d.cta,
      duration: 4.5,
      preset: c.presets[(totalScenes + variant) % c.presets.length],
      motion: 'scale',
      transition: 'fade',
      sfx: 'chime',
      bgImage: null,
      audioUrl: null,
      audioSource: null,
    });

    return {
      title: cleanTopic.slice(0, 48),
      scenes,
      estimatedDuration: scenes.reduce((a, s) => a + s.duration, 0),
    };
  }

  return { generate };
})();
